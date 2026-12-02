import { db } from "../apps/api/src/db";
import { saveSnapshot } from "../apps/api/src/results";
import { letters, quizSchema, snapshotSchema } from "../packages/schemas/index";
import { demoQuizzes } from "./demo";

try {
  const campaign = await db.campaign.upsert({ where: { id: "popquiz-demo" },
    create: { id: "popquiz-demo", name: "The Arcane Archives", demo: true }, update: {} });
  for (const [i, quiz] of demoQuizzes.entries()) {
    const draft = quizSchema.parse(quiz);
    const id = "demo-quiz-" + i, quizId = "demo-version-" + i;
    await db.quiz.upsert({ where: { id }, create: { id, campaignId: campaign.id, draft }, update: {} });
    await db.quizVersion.upsert({ where: { id: quizId }, update: {}, create: {
      id: quizId, quizId: id, data: draft, questions: { create: draft.questions.map((q, position) => ({
        key: q.id, position, data: q,
        options: { create: q.options.map((text, index) => ({ text, letter: letters[index], correct: q.correct === letters[index] })) },
      })) },
    } });
    const q = draft.questions[9], startedAt = Date.now() - (i+1)*86400000;
    await saveSnapshot(campaign.id, snapshotSchema.parse({
      id: "demo-session-" + i, quizId, title: quiz.title, sequence: 50, phase: "completed", index: 9, total: 10,
      deadline: 0, remaining: 0, connected: 0, answered: 3, unanswered: 0, question: q.text, options: q.options,
      correct: q.correct, distribution: [0,2,1,0], startedAt, endedAt: startedAt+290000,
      scores: ["Aster", "Mira", "Thorne"].map((name,j) => ({
        id: "demo-player-" + j, name, team: j < 2 ? "Silver Owls" : "Ember Foxes", points: (9-j)*1000,
        correct: 9-j, incorrect: 1+j, unanswered: 0, averageMs: 6500+j*3000, longest: 6-j, accuracy: (9-j)*10,
      })),
    }));
    const auditId = "demo-audit-" + i;
    await db.audit.upsert({ where: { id: auditId }, create: {
      id: auditId, campaignId: campaign.id, actor: "Demo GM", action: "Completed session · " + quiz.title,
      createdAt: new Date(startedAt + 290000),
    }, update: {} });
  }
} finally { await db.$disconnect(); }
