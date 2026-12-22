// POR QUE EXISTE: o banco de talentos é o único lugar em que o anunciante
// procura candidato ativamente. Três coisas não podem falhar: anunciante
// não verificado não entra (RN-V5), candidato oculto não aparece (RN-C9) e
// CPF/data de nascimento nunca vazam para o anunciante (RN-C8). No contato,
// o e-mail precisa sair depois de o contato estar gravado e a falha do envio
// não pode desfazer o contato (task 21 nasce desta base).
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import {
  createTestContext,
  TestContext,
  loginAs,
  authHeader,
} from "../../utils/app";
import { truncateAll } from "../../setup/truncate";
import {
  createAdvertiser,
  createCourse,
  createStudent,
  DEFAULT_PASSWORD,
} from "../../utils/fixtures";
import { VerificationStatus } from "@/modules/advertiser/types/AdvertiserEnums";
import {
  EducationLevel,
  ProfileVisibility,
} from "@/modules/student/types/StudentEnums";
import { Student } from "@/modules/student/schema/Student.schema";
import { StudentPhone } from "@/modules/student/schema/StudentPhone.schema";
import {
  LanguageLevel,
  StudentLanguage,
} from "@/modules/student/schema/StudentLanguage.schema";
import { StudentSkill } from "@/modules/student/schema/StudentSkill.schema";
import { StudentExperience } from "@/modules/student/schema/StudentExperience.schema";
import { StudentCertification } from "@/modules/student/schema/StudentCertification.schema";
import { Formation } from "@/modules/formation/schema/Formation.schema";
import { FormationStatus } from "@/modules/formation/types/FormationEnums";
import { Contact } from "@/modules/talent/schema/Contact.schema";

let ctx: TestContext;

const TALENT = "/api/v1/talent";
const PHONE = "67999999999";

let cpfSeq = 0;
let emailSeq = 0;

function nextCpf(): string {
  cpfSeq += 1;
  return String(39053344705 + cpfSeq).padStart(11, "0");
}

function nextEmail(): string {
  emailSeq += 1;
  return `talent_cand_${emailSeq}@test.local`;
}

type AdvertiserOverrides = Parameters<typeof createAdvertiser>[2];

async function createVerifiedAdvertiser(overrides: AdvertiserOverrides = {}) {
  const { advertiser, responsible } = await createAdvertiser(
    ctx.dataSource,
    ctx.hasher,
    {
      verification: VerificationStatus.VERIFIED,
      ...overrides,
    },
  );
  const auth = await loginAs(ctx, responsible.email, DEFAULT_PASSWORD);

  return { advertiser, responsible, token: auth.token };
}

async function createCandidate(
  overrides: Partial<Student> & { phoneNumbers?: string[] } = {},
): Promise<Student> {
  const student = await createStudent(ctx.dataSource, ctx.hasher, {
    cpf: nextCpf(),
    email: nextEmail(),
    visibility: ProfileVisibility.VERIFIED_ONLY,
    ...overrides,
  });

  // A fixture não mapeia `bio`; os testes de palavra-chave precisam dela no
  // banco para a coluna gerada `search_vector` valer.
  if (overrides.bio !== undefined) {
    await ctx.dataSource
      .getRepository(Student)
      .update(student.id, { bio: overrides.bio });
    student.bio = overrides.bio;
  }

  return student;
}

async function addFormation(
  studentId: string,
  overrides: Partial<Formation> = {},
): Promise<Formation> {
  const repository = ctx.dataSource.getRepository(Formation);

  return await repository.save(
    repository.create({
      studentId,
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      courseId: null,
      institution: "UFMS",
      status: FormationStatus.IN_PROGRESS,
      startDate: "2024-02-01",
      endDate: null,
      ...overrides,
    }),
  );
}

async function addSkills(studentId: string, ...names: string[]): Promise<void> {
  const repository = ctx.dataSource.getRepository(StudentSkill);
  await repository.save(
    names.map((name) => repository.create({ studentId, name })),
  );
}

async function addLanguages(
  studentId: string,
  languages: { name: string; level: LanguageLevel }[],
): Promise<void> {
  const repository = ctx.dataSource.getRepository(StudentLanguage);
  await repository.save(
    languages.map((language) =>
      repository.create({ studentId, ...language }),
    ),
  );
}

function search(
  token: string,
  query: Record<string, string | number> = {},
) {
  const request = ctx.request.get(TALENT).set(authHeader(token));
  return Object.keys(query).length > 0 ? request.query(query) : request;
}

function getCandidate(token: string, id: string) {
  return ctx.request.get(`${TALENT}/${id}`).set(authHeader(token));
}

function postContact(
  token: string,
  candidateId: string,
  body: Record<string, unknown>,
) {
  return ctx.request
    .post(`${TALENT}/${candidateId}/contacts`)
    .set(authHeader(token))
    .send(body);
}

// RN-C8: além de nenhum campo se chamar cpf/birthDate, os valores também
// não podem aparecer escondidos dentro de outro texto.
function assertNoSensitiveCandidateData(
  value: unknown,
  cpf: string,
  birthDate: string,
): void {
  const seen = new Set<object>();

  const visit = (node: unknown): void => {
    if (typeof node === "string") {
      expect(node).not.toContain(cpf);
      expect(node).not.toContain(birthDate);
      return;
    }

    if (Array.isArray(node)) {
      node.forEach(visit);
      return;
    }

    if (node !== null && typeof node === "object") {
      if (seen.has(node)) return;
      seen.add(node);

      for (const [key, child] of Object.entries(node)) {
        expect(["cpf", "birthdate", "birth_date"]).not.toContain(
          key.toLowerCase(),
        );
        visit(child);
      }
    }
  };

  visit(value);
}

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
  ctx.emailSender.reset();
});

describe("RF27 / RN-V5 — só anunciante verificado entra", () => {
  it("sem token responde 401 nas três rotas", async () => {
    const candidate = await createCandidate();

    await ctx.request.get(TALENT).expect(401);
    await ctx.request.get(`${TALENT}/${candidate.id}`).expect(401);
    await ctx.request
      .post(`${TALENT}/${candidate.id}/contacts`)
      .send({ message: "Temos interesse no seu perfil." })
      .expect(401);
  });

  it("token de candidato responde 403 nas três rotas", async () => {
    const candidate = await createCandidate();
    const { token } = await loginAs(ctx, candidate.email, DEFAULT_PASSWORD);

    await search(token).expect(403);
    await getCandidate(token, candidate.id).expect(403);
    await postContact(token, candidate.id, {
      message: "Temos interesse no seu perfil.",
    }).expect(403);

    expect(
      await ctx.dataSource.getRepository(Contact).count(),
    ).toBe(0);
    expect(ctx.emailSender.sent).toHaveLength(0);
  });

  it("anunciante pendente ou recusado responde 403 na busca, no perfil e no contato", async () => {
    const candidate = await createCandidate();

    for (const [index, verification] of [
      VerificationStatus.PENDING,
      VerificationStatus.REJECTED,
    ].entries()) {
      const { responsible } = await createAdvertiser(
        ctx.dataSource,
        ctx.hasher,
        {
          document: `1122233300018${index}`,
          verification,
        },
      );
      const auth = await loginAs(ctx, responsible.email, DEFAULT_PASSWORD);

      await search(auth.token).expect(403);
      await getCandidate(auth.token, candidate.id).expect(403);
      await postContact(auth.token, candidate.id, {
        message: "Temos interesse no seu perfil.",
      }).expect(403);
    }

    expect(
      await ctx.dataSource.getRepository(Contact).count(),
    ).toBe(0);
    expect(ctx.emailSender.sent).toHaveLength(0);
  });

  it("anunciante verificado acessa a busca", async () => {
    await createCandidate({ name: "Ana Visível" });
    const { token } = await createVerifiedAdvertiser();

    const res = await search(token);

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.items[0].name).toBe("Ana Visível");
  });
});

describe("RF27 / RN-C9 — visibilidade no banco de talentos", () => {
  it("só aparecem candidatos so_verificados ou publico; oculto e inativo ficam fora", async () => {
    const hidden = await createCandidate({
      name: "Candidato Oculto",
      visibility: ProfileVisibility.HIDDEN,
    });
    const verifiedOnly = await createCandidate({
      name: "Candidato Só Verificados",
      visibility: ProfileVisibility.VERIFIED_ONLY,
    });
    const publiclyVisible = await createCandidate({
      name: "Candidato Público",
      visibility: ProfileVisibility.PUBLIC,
    });
    const inactive = await createCandidate({
      name: "Candidato Inativo",
      visibility: ProfileVisibility.PUBLIC,
      active: false,
    });
    const { token } = await createVerifiedAdvertiser();

    const res = await search(token);

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
    const ids = res.body.data.items.map((item: { id: string }) => item.id);
    expect(ids).toEqual(
      expect.arrayContaining([verifiedOnly.id, publiclyVisible.id]),
    );
    expect(ids).not.toContain(hidden.id);
    expect(ids).not.toContain(inactive.id);
  });

  it("perfil de candidato oculto ou inativo responde 404, e não 403", async () => {
    const hidden = await createCandidate({
      visibility: ProfileVisibility.HIDDEN,
    });
    const inactive = await createCandidate({
      visibility: ProfileVisibility.PUBLIC,
      active: false,
    });
    const publicCandidate = await createCandidate({
      visibility: ProfileVisibility.PUBLIC,
    });
    const { token } = await createVerifiedAdvertiser();

    await getCandidate(token, hidden.id).expect(404);
    await getCandidate(token, inactive.id).expect(404);
    await getCandidate(token, publicCandidate.id).expect(200);
  });

  it("contatar candidato oculto responde 404 e não grava contato nem envia e-mail", async () => {
    const hidden = await createCandidate({
      visibility: ProfileVisibility.HIDDEN,
    });
    const { token } = await createVerifiedAdvertiser();

    await postContact(token, hidden.id, {
      message: "Temos interesse no seu perfil.",
    }).expect(404);

    expect(
      await ctx.dataSource.getRepository(Contact).count(),
    ).toBe(0);
    expect(ctx.emailSender.sent).toHaveLength(0);
  });
});

describe("RF27 — busca, filtros e paginação", () => {
  async function seedSearchCandidates() {
    const courseA = await createCourse(ctx.dataSource, {
      name: "Análise e Desenvolvimento de Sistemas",
    });
    const courseB = await createCourse(ctx.dataSource, {
      name: "Administração",
    });

    const ana = await createCandidate({
      name: "Ana Desenvolvedora",
      city: "Campo Grande",
      educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      visibility: ProfileVisibility.VERIFIED_ONLY,
      bio: "Trabalho com planilhas e relatórios de sistemas.",
    });
    // Duas formações no MESMO curso: a busca por curso não pode duplicar a
    // candidata nem inflar o total (EXISTS, não JOIN).
    await addFormation(ana.id, { courseId: courseA.id });
    await addFormation(ana.id, {
      courseId: courseA.id,
      institution: "UFMS",
      startDate: "2023-02-01",
    });
    await addSkills(ana.id, "TypeScript", "SQL");
    await addLanguages(ana.id, [
      { name: "Inglês", level: LanguageLevel.FLUENT },
      { name: "Espanhol", level: LanguageLevel.INTERMEDIATE },
    ]);

    const bruno = await createCandidate({
      name: "Bruno Administrativo",
      city: "Dourados",
      educationLevel: EducationLevel.HIGH_SCHOOL_COMPLETE,
      visibility: ProfileVisibility.PUBLIC,
      bio: "Atendimento ao cliente e rotinas de escritório.",
    });
    await addFormation(bruno.id, {
      courseId: courseB.id,
      level: EducationLevel.TECHNICAL_IN_PROGRESS,
    });
    await addSkills(bruno.id, "Excel");
    await addLanguages(bruno.id, [
      { name: "Espanhol", level: LanguageLevel.INTERMEDIATE },
    ]);

    return { ana, bruno, courseA, courseB };
  }

  it("devolve resumo com formações, habilidades e idiomas sem duplicar linhas", async () => {
    const { ana, bruno } = await seedSearchCandidates();
    const { token } = await createVerifiedAdvertiser();

    const res = await search(token);

    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(2);
    expect(res.body.data.items).toHaveLength(2);

    const anaSummary = res.body.data.items.find(
      (item: { id: string }) => item.id === ana.id,
    );
    expect(anaSummary).toMatchObject({
      id: ana.id,
      name: "Ana Desenvolvedora",
      city: "Campo Grande",
      educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      visibility: ProfileVisibility.VERIFIED_ONLY,
      bio: "Trabalho com planilhas e relatórios de sistemas.",
    });
    expect(anaSummary.formations).toHaveLength(2);
    expect(anaSummary.formations.every(
      (formation: { courseId: string }) => formation.courseId !== null,
    )).toBe(true);
    expect(anaSummary.skills).toEqual(
      expect.arrayContaining(["TypeScript", "SQL"]),
    );
    expect(anaSummary.skills).toHaveLength(2);
    expect(anaSummary.languages).toEqual(
      expect.arrayContaining([
        { name: "Inglês", level: LanguageLevel.FLUENT },
        { name: "Espanhol", level: LanguageLevel.INTERMEDIATE },
      ]),
    );
    expect(anaSummary.languages).toHaveLength(2);
    assertNoSensitiveCandidateData(res.body, "39053344705", "2000-01-01");

    // O resumo não carrega contato/currículo; isso fica no perfil (RN-C8).
    expect(anaSummary).not.toHaveProperty("email");
    expect(anaSummary).not.toHaveProperty("phones");
    expect(anaSummary).not.toHaveProperty("resumeUrl");

    const brunoSummary = res.body.data.items.find(
      (item: { id: string }) => item.id === bruno.id,
    );
    expect(brunoSummary.name).toBe("Bruno Administrativo");
  });

  it("filtra por escolaridade, cidade, curso, habilidade, idioma e palavra-chave", async () => {
    const { ana, bruno, courseA } = await seedSearchCandidates();
    const { token } = await createVerifiedAdvertiser();

    const byEducation = await search(token, {
      educationLevel: EducationLevel.HIGH_SCHOOL_COMPLETE,
    });
    expect(byEducation.body.data.total).toBe(1);
    expect(byEducation.body.data.items[0].id).toBe(bruno.id);

    const byCity = await search(token, { city: "campo grande" });
    expect(byCity.body.data.total).toBe(1);
    expect(byCity.body.data.items[0].id).toBe(ana.id);

    const byCourse = await search(token, { courseId: courseA.id });
    expect(byCourse.body.data.total).toBe(1);
    expect(byCourse.body.data.items).toHaveLength(1);
    expect(byCourse.body.data.items[0].id).toBe(ana.id);
    expect(byCourse.body.data.items[0].formations).toHaveLength(2);

    const bySkill = await search(token, { skill: "typescript" });
    expect(bySkill.body.data.total).toBe(1);
    expect(bySkill.body.data.items[0].id).toBe(ana.id);

    const byLanguage = await search(token, { language: "inglês" });
    expect(byLanguage.body.data.total).toBe(1);
    expect(byLanguage.body.data.items[0].id).toBe(ana.id);

    const byKeywordName = await search(token, { keyword: "desenvolvedora" });
    expect(byKeywordName.body.data.total).toBe(1);
    expect(byKeywordName.body.data.items[0].id).toBe(ana.id);

    const byKeywordBio = await search(token, { keyword: "planilhas" });
    expect(byKeywordBio.body.data.total).toBe(1);
    expect(byKeywordBio.body.data.items[0].id).toBe(ana.id);

    const combined = await search(token, {
      educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      city: "CAMPO GRANDE",
      courseId: courseA.id,
      skill: "TypeScript",
      language: "inglês",
      keyword: "planilhas",
    });
    expect(combined.body.data.total).toBe(1);
    expect(combined.body.data.items[0].id).toBe(ana.id);

    const noMatch = await search(token, { city: "Dourados", skill: "TypeScript" });
    expect(noMatch.body.data.total).toBe(0);
    expect(noMatch.body.data.items).toEqual([]);
  });

  it("pagina de 20 em 20 com total e ordem estável", async () => {
    for (let i = 0; i < 21; i += 1) {
      await createCandidate({
        name: `Candidato ${String(i).padStart(2, "0")}`,
        visibility: ProfileVisibility.PUBLIC,
      });
    }
    const { token } = await createVerifiedAdvertiser();

    const page1 = await search(token);
    expect(page1.status).toBe(200);
    expect(page1.body.data.items).toHaveLength(20);
    expect(page1.body.data.total).toBe(21);
    expect(page1.body.data.page).toBe(1);
    expect(page1.body.data.limit).toBe(20);

    const page2 = await search(token, { page: 2 });
    expect(page2.body.data.items).toHaveLength(1);
    expect(page2.body.data.total).toBe(21);
    expect(page2.body.data.page).toBe(2);

    const ids = [
      ...page1.body.data.items.map((item: { id: string }) => item.id),
      ...page2.body.data.items.map((item: { id: string }) => item.id),
    ];
    expect(new Set(ids).size).toBe(21);

    const page3 = await search(token, { page: 3 });
    expect(page3.body.data.items).toEqual([]);
    expect(page3.body.data.total).toBe(21);
  });

  it("filtro inválido ou parâmetro desconhecido responde 400", async () => {
    const { token } = await createVerifiedAdvertiser();

    await search(token, { educationLevel: "doutorado" }).expect(400);
    await search(token, { courseId: "nao-uuid" }).expect(400);
    await search(token, { page: 0 }).expect(400);
    await search(token, { unknown: "x" }).expect(400);
    await search(token, { city: "a" }).expect(400);
  });
});

describe("RF27 / RN-C8 — perfil do candidato", () => {
  it("devolve o perfil profissional completo sem CPF nem data de nascimento", async () => {
    const course = await createCourse(ctx.dataSource, {
      name: "Análise e Desenvolvimento de Sistemas",
    });
    const candidate = await createCandidate({
      cpf: "39053344705",
      name: "Ana Candidata",
      email: "ana.perfil@test.local",
      birthDate: "2000-01-01",
      city: "Campo Grande",
      educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      visibility: ProfileVisibility.VERIFIED_ONLY,
      phoneNumbers: ["67988887777", PHONE],
    });

    await ctx.dataSource.getRepository(Student).update(candidate.id, {
      bio: "Desenvolvedora em formação",
      photoUrl: "https://cdn.example.com/ana.jpg",
      resumeUrl: "https://drive.google.com/file/d/curriculo/view",
      linkedinUrl: "https://www.linkedin.com/in/ana",
      portfolioUrl: "https://github.com/ana",
    });
    await ctx.dataSource
      .getRepository(StudentPhone)
      .update(
        { studentId: candidate.id, number: "67988887777" },
        { isWhatsapp: true },
      );
    await addFormation(candidate.id, {
      courseId: course.id,
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      institution: "UFMS",
      status: FormationStatus.IN_PROGRESS,
      startDate: "2024-03-01",
    });
    await addSkills(candidate.id, "TypeScript", "SQL");
    await addLanguages(candidate.id, [
      { name: "Inglês", level: LanguageLevel.FLUENT },
      { name: "Espanhol", level: LanguageLevel.INTERMEDIATE },
    ]);

    const experienceRepo = ctx.dataSource.getRepository(StudentExperience);
    await experienceRepo.save(
      experienceRepo.create({
        studentId: candidate.id,
        company: "ONG Exemplo",
        role: "Monitora",
        startDate: "2023-01-01",
        endDate: null,
        description: "Apoio em aulas de programação",
      }),
    );
    const certificationRepo = ctx.dataSource.getRepository(
      StudentCertification,
    );
    await certificationRepo.save(
      certificationRepo.create({
        studentId: candidate.id,
        name: "AWS Cloud Practitioner",
        issuer: "AWS",
        issuedAt: "2025-05-10",
        expiresAt: null,
        credentialUrl: "https://www.credly.com/badges/exemplo",
      }),
    );

    const { token } = await createVerifiedAdvertiser();
    const res = await getCandidate(token, candidate.id);

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      id: candidate.id,
      name: "Ana Candidata",
      email: "ana.perfil@test.local",
      city: "Campo Grande",
      educationLevel: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      bio: "Desenvolvedora em formação",
      photoUrl: "https://cdn.example.com/ana.jpg",
      resumeUrl: "https://drive.google.com/file/d/curriculo/view",
      linkedinUrl: "https://www.linkedin.com/in/ana",
      portfolioUrl: "https://github.com/ana",
    });
    expect(res.body.data.phones).toEqual(
      expect.arrayContaining([
        { number: "67988887777", isWhatsapp: true },
        { number: PHONE, isWhatsapp: false },
      ]),
    );
    expect(res.body.data.formations).toEqual([
      expect.objectContaining({
        level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
        courseId: course.id,
        courseName: "Análise e Desenvolvimento de Sistemas",
        institution: "UFMS",
        status: FormationStatus.IN_PROGRESS,
        startDate: "2024-03-01",
      }),
    ]);
    expect(res.body.data.skills).toEqual(
      expect.arrayContaining(["TypeScript", "SQL"]),
    );
    expect(res.body.data.languages).toEqual(
      expect.arrayContaining([
        { name: "Inglês", level: LanguageLevel.FLUENT },
        { name: "Espanhol", level: LanguageLevel.INTERMEDIATE },
      ]),
    );
    expect(res.body.data.experiences).toEqual([
      expect.objectContaining({
        company: "ONG Exemplo",
        role: "Monitora",
        description: "Apoio em aulas de programação",
      }),
    ]);
    expect(res.body.data.certifications).toEqual([
      expect.objectContaining({
        name: "AWS Cloud Practitioner",
        issuer: "AWS",
      }),
    ]);

    assertNoSensitiveCandidateData(
      res.body,
      "39053344705",
      "2000-01-01",
    );
    expect(res.body.data).not.toHaveProperty("passwordHash");
    expect(res.body.data).not.toHaveProperty("failedLogins");
  });

  it("id malformado responde 400 e candidato inexistente responde 404", async () => {
    const { token } = await createVerifiedAdvertiser();

    await getCandidate(token, "nao-uuid").expect(400);
    await getCandidate(
      token,
      "00000000-0000-4000-8000-000000000000",
    ).expect(404);
  });
});

describe("RF27 — mensagem de interesse e contato", () => {
  it("grava o contato com anunciante, responsável e mensagem, e envia o e-mail depois do commit", async () => {
    const { advertiser, responsible, token } = await createVerifiedAdvertiser(
      { displayName: "Empresa Interessada" },
    );
    const candidate = await createCandidate({
      cpf: "39053344705",
      email: "candidato.contato@test.local",
    });

    let contactAtEmailTime: Contact | null = null;
    ctx.emailSender.onSend = async () => {
      contactAtEmailTime = await ctx.dataSource
        .getRepository(Contact)
        .findOneBy({ candidateId: candidate.id });
    };

    const res = await postContact(token, candidate.id, {
      message: "  Temos interesse no seu perfil.  ",
    });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe("success");
    expect(res.body.data).toMatchObject({
      advertiserId: advertiser.id,
      candidateId: candidate.id,
      sentBy: responsible.id,
      message: "Temos interesse no seu perfil.",
    });
    expect(res.body.data.id).toBeTruthy();
    expect(Number.isNaN(Date.parse(res.body.data.createdAt))).toBe(false);

    // O contato já estava commitado quando o e-mail começou a sair.
    expect(contactAtEmailTime).not.toBeNull();
    expect(contactAtEmailTime?.message).toBe(
      "Temos interesse no seu perfil.",
    );

    const stored = await ctx.dataSource
      .getRepository(Contact)
      .findOneByOrFail({ id: res.body.data.id });
    expect(stored).toMatchObject({
      advertiserId: advertiser.id,
      candidateId: candidate.id,
      sentBy: responsible.id,
      message: "Temos interesse no seu perfil.",
    });

    expect(ctx.emailSender.sent).toHaveLength(1);
    const email = ctx.emailSender.sent[0];
    expect(email.to).toBe("candidato.contato@test.local");
    expect(email.subject).toMatch(/interesse/i);
    expect(email.body).toContain("Empresa Interessada");
    expect(email.body).toContain("Temos interesse no seu perfil.");

    assertNoSensitiveCandidateData(
      res.body,
      "39053344705",
      "2000-01-01",
    );
  });

  it("falha no envio do e-mail não desfaz o contato", async () => {
    const { token } = await createVerifiedAdvertiser();
    const candidate = await createCandidate();

    ctx.emailSender.failNext = true;

    const res = await postContact(token, candidate.id, {
      message: "Temos interesse no seu perfil.",
    });

    expect(res.status).toBe(201);
    expect(ctx.emailSender.sent).toHaveLength(0);
    expect(
      await ctx.dataSource.getRepository(Contact).count(),
    ).toBe(1);

    // O contato continua podendo ser reenviado depois; não há UK no par.
    const retry = await postContact(token, candidate.id, {
      message: "Segunda mensagem.",
    });
    expect(retry.status).toBe(201);
    expect(ctx.emailSender.sent).toHaveLength(1);
    expect(
      await ctx.dataSource.getRepository(Contact).count(),
    ).toBe(2);
  });

  it("valida mensagem e id: 400 sem gravar contato", async () => {
    const { token } = await createVerifiedAdvertiser();
    const candidate = await createCandidate();

    await postContact(token, candidate.id, {}).expect(400);
    await postContact(token, candidate.id, { message: "   " }).expect(400);
    await postContact(token, candidate.id, {
      message: "x".repeat(2001),
    }).expect(400);
    await postContact(token, candidate.id, {
      message: "Válida",
      extra: true,
    }).expect(400);
    await postContact(token, "nao-uuid", {
      message: "Válida",
    }).expect(400);

    expect(
      await ctx.dataSource.getRepository(Contact).count(),
    ).toBe(0);
    expect(ctx.emailSender.sent).toHaveLength(0);
  });
});
