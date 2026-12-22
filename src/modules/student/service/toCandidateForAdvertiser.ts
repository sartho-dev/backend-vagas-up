import { Formation } from "../../formation/schema/Formation.schema";
import { Student } from "../schema/Student.schema";
import { CandidateForAdvertiserResult } from "../types/CandidateForAdvertiserTypes";

function byNewest(a: string, b: string): number {
  return a < b ? 1 : a > b ? -1 : 0;
}

// RN-C8: nome, e-mail, telefone, cidade, escolaridade, formações e perfil
// profissional. CPF e data de nascimento NÃO entram neste mapper — mesmo que
// estejam carregados na entidade `Student`, não há campo para onde vazarem.
// Compartilhado entre a candidatura (task 17) e o banco de talentos (task 18)
// para os dois lados do anunciante mostrarem exatamente o mesmo perfil.
export function toCandidateForAdvertiser(
  student: Student,
  formations: Formation[],
): CandidateForAdvertiserResult {
  return {
    id: student.id,
    name: student.name,
    email: student.email,
    city: student.city,
    educationLevel: student.educationLevel,
    phones: (student.phones ?? []).map((phone) => ({
      number: phone.number,
      isWhatsapp: phone.isWhatsapp,
    })),
    formations: formations.map((formation) => ({
      id: formation.id,
      level: formation.level,
      courseId: formation.courseId,
      courseName: formation.course?.name ?? null,
      institution: formation.institution,
      status: formation.status,
      startDate: formation.startDate,
      endDate: formation.endDate,
    })),
    bio: student.bio,
    photoUrl: student.photoUrl,
    resumeUrl: student.resumeUrl,
    linkedinUrl: student.linkedinUrl,
    portfolioUrl: student.portfolioUrl,
    languages: (student.languages ?? [])
      .map((language) => ({ name: language.name, level: language.level }))
      .sort((a, b) => a.name.localeCompare(b.name)),
    experiences: (student.experiences ?? [])
      .map((experience) => ({
        company: experience.company,
        role: experience.role,
        startDate: experience.startDate,
        endDate: experience.endDate,
        description: experience.description,
      }))
      .sort((a, b) => byNewest(a.startDate, b.startDate)),
    skills: (student.skills ?? [])
      .map((skill) => skill.name)
      .sort((a, b) => a.localeCompare(b)),
    certifications: (student.certifications ?? [])
      .map((certification) => ({
        name: certification.name,
        issuer: certification.issuer,
        issuedAt: certification.issuedAt,
        expiresAt: certification.expiresAt,
        credentialUrl: certification.credentialUrl,
      }))
      .sort((a, b) => byNewest(a.issuedAt, b.issuedAt)),
  };
}
