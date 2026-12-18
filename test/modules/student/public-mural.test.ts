// POR QUE EXISTE: o mural é a única superfície totalmente pública que mostra
// candidatos. Duas falhas aqui são graves: expor quem escolheu `oculto` ou
// `so_verificados`, e vazar contato/link de quem é `publico`. Este teste
// verifica o JSON inteiro, não só os campos conhecidos, e confere que o total
// por curso continua contando ocultos sem revelar quem são.
import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { createTestContext, TestContext } from "../../utils/app";
import { truncateAll } from "../../setup/truncate";
import { createCourse, createStudent } from "../../utils/fixtures";
import { Student } from "@/modules/student/schema/Student.schema";
import {
  EducationLevel,
  ProfileVisibility,
} from "@/modules/student/types/StudentEnums";
import { Formation } from "@/modules/formation/schema/Formation.schema";
import { FormationStatus } from "@/modules/formation/types/FormationEnums";

let ctx: TestContext;

const MURAL = "/api/v1/public/students";
let cpfSeq = 0;
let emailSeq = 0;

function nextCpf(): string {
  cpfSeq += 1;
  return String(39053344705 + cpfSeq).padStart(11, "0");
}

function nextEmail(): string {
  emailSeq += 1;
  return `mural_${emailSeq}@test.local`;
}

async function createCandidate(
  overrides: Partial<Student> & { phoneNumbers?: string[] } = {},
): Promise<Student> {
  const {
    photoUrl,
    resumeUrl,
    linkedinUrl,
    portfolioUrl,
    ...fixtureOverrides
  } = overrides;

  const student = await createStudent(ctx.dataSource, ctx.hasher, {
    cpf: nextCpf(),
    email: nextEmail(),
    visibility: ProfileVisibility.PUBLIC,
    ...fixtureOverrides,
  });

  // A fixture só grava os campos do cadastro; os opcionais do perfil
  // profissional entram por UPDATE para provar que não vazam no mural.
  const extra = {
    ...(photoUrl !== undefined ? { photoUrl } : {}),
    ...(resumeUrl !== undefined ? { resumeUrl } : {}),
    ...(linkedinUrl !== undefined ? { linkedinUrl } : {}),
    ...(portfolioUrl !== undefined ? { portfolioUrl } : {}),
  };

  if (Object.keys(extra).length > 0) {
    await ctx.dataSource.getRepository(Student).update(student.id, extra);
    Object.assign(student, extra);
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

beforeAll(async () => {
  ctx = await createTestContext();
});

beforeEach(async () => {
  await truncateAll();
});

describe("RF19 / RN-C9 — mural público sem login", () => {
  it("visitante sem token recebe 200 e só o DTO permitido do cartão", async () => {
    const course = await createCourse(ctx.dataSource, {
      name: "Administração",
    });
    const candidate = await createCandidate({
      name: "Ana Maria Silva",
      city: "Campo Grande",
      educationLevel: EducationLevel.HIGH_SCHOOL_COMPLETE,
      phoneNumbers: ["67999999999"],
      photoUrl: "https://cdn.example.com/ana.jpg",
      resumeUrl: "https://drive.google.com/file/d/curriculo/view",
      linkedinUrl: "https://www.linkedin.com/in/ana",
      portfolioUrl: "https://github.com/ana",
    });
    await addFormation(candidate.id, {
      courseId: course.id,
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      institution: "UFMS",
      status: FormationStatus.IN_PROGRESS,
      startDate: "2024-03-01",
    });

    const res = await ctx.request.get(MURAL).expect(200);

    expect(res.body.status).toBe("success");
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.page).toBe(1);
    expect(res.body.data.limit).toBe(20);

    const card = res.body.data.items[0];
    expect(Object.keys(card).sort()).toEqual([
      "city",
      "educationLevel",
      "name",
      "photoUrl",
      "principalFormation",
    ]);
    expect(card).toEqual({
      name: "Ana S.",
      photoUrl: "https://cdn.example.com/ana.jpg",
      city: "Campo Grande",
      educationLevel: EducationLevel.HIGH_SCHOOL_COMPLETE,
      principalFormation: {
        level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
        courseName: "Administração",
        institution: "UFMS",
        status: FormationStatus.IN_PROGRESS,
      },
    });

    // Verifica o JSON inteiro: nenhum dado de contato, documento, nome
    // completo ou link profissional pode aparecer em chave ou valor algum.
    const json = JSON.stringify(res.body);
    for (const forbidden of [
      candidate.email,
      candidate.cpf,
      candidate.birthDate,
      "67999999999",
      "Ana Maria Silva",
      candidate.resumeUrl!,
      candidate.linkedinUrl!,
      candidate.portfolioUrl!,
      "resumeUrl",
      "linkedinUrl",
      "portfolioUrl",
      "phone",
      "cpf",
    ]) {
      expect(json).not.toContain(forbidden);
    }
  });

  it("só candidatos público e ativos viram cartão", async () => {
    await createCandidate({ name: "Público Um" });
    await createCandidate({
      name: "Oculto Dois",
      visibility: ProfileVisibility.HIDDEN,
    });
    await createCandidate({
      name: "Só Verificados Três",
      visibility: ProfileVisibility.VERIFIED_ONLY,
    });
    await createCandidate({
      name: "Inativo Quatro",
      visibility: ProfileVisibility.PUBLIC,
      active: false,
    });

    const res = await ctx.request.get(MURAL).expect(200);

    expect(res.body.data.total).toBe(1);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0]).toMatchObject({
      name: "Público U.",
      photoUrl: null,
    });

    const json = JSON.stringify(res.body);
    expect(json).not.toContain("Oculto");
    expect(json).not.toContain("Só Verificados");
    expect(json).not.toContain("Inativo");
    expect(json).not.toContain("Público Um");
  });

  it("conta ocultos e só verificados no total do curso, mas não desativados", async () => {
    const admin = await createCourse(ctx.dataSource, {
      name: "Administração",
    });
    const empty = await createCourse(ctx.dataSource, {
      name: "Curso Sem Candidatos",
    });

    const publicCandidate = await createCandidate({ name: "Público Um" });
    const hidden = await createCandidate({
      name: "Oculto Dois",
      visibility: ProfileVisibility.HIDDEN,
    });
    const verifiedOnly = await createCandidate({
      name: "Só Verificados Três",
      visibility: ProfileVisibility.VERIFIED_ONLY,
    });
    const inactive = await createCandidate({
      name: "Inativo Quatro",
      visibility: ProfileVisibility.PUBLIC,
      active: false,
    });

    for (const candidate of [publicCandidate, hidden, verifiedOnly, inactive]) {
      await addFormation(candidate.id, { courseId: admin.id });
    }
    // Duas formações no mesmo curso para a mesma pessoa: conta uma vez.
    await addFormation(publicCandidate.id, {
      courseId: admin.id,
      startDate: "2022-02-01",
    });

    const res = await ctx.request.get(MURAL).expect(200);

    const totals = new Map<string, { total: number; [key: string]: unknown }>(
      res.body.data.courseTotals.map(
        (item: { courseName: string; total: number }) => [item.courseName, item],
      ),
    );
    expect(totals.get("Administração")?.total).toBe(3);
    expect(totals.get("Curso Sem Candidatos")?.total).toBe(0);
    expect(totals.get(empty.name)?.total).toBe(0);

    const admTotal = totals.get("Administração")!;
    expect(Object.keys(admTotal).sort()).toEqual([
      "courseId",
      "courseName",
      "total",
    ]);
    expect(admTotal.courseId).toBe(admin.id);

    // Só o candidato público vira cartão; ocultos contam apenas como número.
    expect(res.body.data.total).toBe(1);
    const json = JSON.stringify(res.body);
    expect(json).not.toContain("Oculto Dois");
    expect(json).not.toContain("Só Verificados Três");
    expect(json).not.toContain("Inativo Quatro");
    expect(json).not.toContain("Oculto D.");
    expect(json).not.toContain("Só V.");
  });

  it("define a formação principal por escolaridade, situação e início", async () => {
    const admin = await createCourse(ctx.dataSource, {
      name: "Administração",
    });
    const engineering = await createCourse(ctx.dataSource, {
      name: "Engenharia",
    });

    const ana = await createCandidate({ name: "Ana Principal" });
    await addFormation(ana.id, {
      courseId: admin.id,
      level: EducationLevel.HIGH_SCHOOL_COMPLETE,
      status: FormationStatus.COMPLETED,
      startDate: "2020-02-01",
      endDate: "2022-12-01",
    });
    await addFormation(ana.id, {
      courseId: engineering.id,
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      status: FormationStatus.IN_PROGRESS,
      startDate: "2024-02-01",
    });

    // Mesma escolaridade: em andamento vence concluída mesmo tendo começado
    // antes.
    const bruno = await createCandidate({ name: "Bruno Empate" });
    await addFormation(bruno.id, {
      courseId: admin.id,
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      status: FormationStatus.COMPLETED,
      startDate: "2025-02-01",
      endDate: "2025-12-01",
    });
    await addFormation(bruno.id, {
      courseId: engineering.id,
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      status: FormationStatus.IN_PROGRESS,
      startDate: "2023-02-01",
    });

    await createCandidate({ name: "Carla Sem Formação" });

    const res = await ctx.request.get(MURAL).expect(200);
    const byName = new Map<string, { principalFormation: unknown }>(
      res.body.data.items.map(
        (item: { name: string; principalFormation: unknown }) => [
          item.name,
          item,
        ],
      ),
    );

    expect(byName.get("Ana P.")?.principalFormation).toEqual({
      level: EducationLevel.UNDERGRADUATE_IN_PROGRESS,
      courseName: "Engenharia",
      institution: "UFMS",
      status: FormationStatus.IN_PROGRESS,
    });
    expect(byName.get("Bruno E.")?.principalFormation).toMatchObject({
      courseName: "Engenharia",
      status: FormationStatus.IN_PROGRESS,
    });
    expect(byName.get("Carla F.")?.principalFormation).toBeNull();
  });

  it("abrevia o nome para primeiro nome + inicial do último sobrenome", async () => {
    const cases: [string, string][] = [
      ["Ana", "Ana"],
      ["Ana Silva", "Ana S."],
      ["Ana Maria de Souza", "Ana S."],
      ["  Álvaro   Nóbrega  ", "Álvaro N."],
    ];

    for (const [fullName] of cases) {
      await createCandidate({ name: fullName });
    }

    const res = await ctx.request.get(MURAL).expect(200);

    const names = res.body.data.items
      .map((item: { name: string }) => item.name)
      .sort();
    expect(names).toEqual(cases.map(([, abbreviated]) => abbreviated).sort());
  });

  it("pagina de 20 em 20 com ordem estável, sem repetir nem pular", async () => {
    for (let i = 0; i < 22; i += 1) {
      const suffix = String(i).padStart(2, "0");
      await createCandidate({ name: `Pessoa${suffix} Sobrenome` });
    }

    const page1 = await ctx.request.get(MURAL).expect(200);
    expect(page1.body.data.items).toHaveLength(20);
    expect(page1.body.data.total).toBe(22);
    expect(page1.body.data.page).toBe(1);
    expect(page1.body.data.limit).toBe(20);

    const page1Again = await ctx.request.get(`${MURAL}?page=1`).expect(200);
    expect(
      page1Again.body.data.items.map((item: { name: string }) => item.name),
    ).toEqual(
      page1.body.data.items.map((item: { name: string }) => item.name),
    );

    const page2 = await ctx.request.get(`${MURAL}?page=2`).expect(200);
    expect(page2.body.data.items).toHaveLength(2);
    expect(page2.body.data.total).toBe(22);

    const ids = [
      ...page1.body.data.items.map((item: { name: string }) => item.name),
      ...page2.body.data.items.map((item: { name: string }) => item.name),
    ];
    expect(new Set(ids).size).toBe(22);

    const page3 = await ctx.request.get(`${MURAL}?page=3`).expect(200);
    expect(page3.body.data.items).toEqual([]);
    expect(page3.body.data.total).toBe(22);
  });

  it("parâmetro inválido ou desconhecido responde 400 e não 200", async () => {
    await ctx.request.get(`${MURAL}?page=0`).expect(400);
    await ctx.request.get(`${MURAL}?page=abc`).expect(400);
    await ctx.request.get(`${MURAL}?limit=5000`).expect(400);
    await ctx.request.get(`${MURAL}?desconhecido=1`).expect(400);
  });
});
