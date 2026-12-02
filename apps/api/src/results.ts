import { Prisma } from "@prisma/client";
import { db } from "./db";
import type { Snapshot } from "../../../packages/schemas/index";

export async function saveSnapshot(campaignId: string, snapshot: Snapshot) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(async tx => {
        const key = { campaignId, externalId: snapshot.id };
        const prior = await tx.quizSession.findUnique({ where: { campaignId_externalId: key } });
        if (prior && (prior.sequence >= snapshot.sequence || prior.phase === "completed")) return prior;
        const version = await tx.quizVersion.findFirst({ where: { id: snapshot.quizId, quiz: { campaignId } } });
        const data = {
          sequence: snapshot.sequence, phase: snapshot.phase, snapshot,
          startedAt: new Date(snapshot.startedAt), endedAt: snapshot.endedAt ? new Date(snapshot.endedAt) : null,
        };
        const saved = prior
          ? await tx.quizSession.update({ where: { id: prior.id }, data })
          : await tx.quizSession.create({ data: { ...key, ...data, versionId: version?.id } });
        await tx.integrationEvent.create({ data: { sessionId: saved.id, sequence: snapshot.sequence } });
        if (snapshot.phase !== "completed") return saved;
        const players = new Map<string, string>();
        for (const score of snapshot.scores) {
          const player = await tx.player.upsert({
            where: { campaignId_roll20Id: { campaignId, roll20Id: score.id } },
            create: { campaignId, roll20Id: score.id, name: score.name }, update: { name: score.name },
          });
          players.set(score.id, player.id);
          const team = score.team ? await tx.team.upsert({
            where: { campaignId_name: { campaignId, name: score.team } },
            create: { campaignId, name: score.team }, update: {},
          }) : null;
          await tx.sessionScore.create({ data: {
            sessionId: saved.id, playerId: player.id, teamId: team?.id, points: score.points, data: score,
          } });
        }
        const answers = (snapshot.answers ?? []).flatMap(answer => {
          const playerId = players.get(answer.playerId);
          return playerId ? [{ sessionId: saved.id, playerId, questionId: answer.questionId,
            choice: answer.choice, at: new Date(answer.at), elapsedMs: answer.elapsedMs }] : [];
        });
        if (answers.length) await tx.playerAnswer.createMany({ data: answers, skipDuplicates: true });
        return saved;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || !["P2034", "P2002"].includes(error.code) || attempt >= 3) throw error;
    }
  }
}
