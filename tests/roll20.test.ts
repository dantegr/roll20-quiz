import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { decodeResults, importCommands } from "../packages/protocol/index";
import { defaults, publishedSchema, snapshotSchema } from "../packages/schemas/index";
import { demoQuizzes } from "../prisma/demo";
import { sandbox } from "./sandbox";

const quiz = (settings = defaults) => publishedSchema.parse({
  ...demoQuizzes[0], id: "quiz-unit", questions: demoQuizzes[0].questions.slice(0,2).map(q => ({ ...q, seconds: 5 })), settings,
});
let game: ReturnType<typeof sandbox>;
function install(settings = defaults) {
  importCommands(quiz(settings), "transfer").forEach(line => game.send(line));
  game.send("!quiz start quiz-unit");
}
function read() {
  game.output.length = 0;
  game.send("!quiz bridge sync-result");
  return snapshotSchema.parse(decodeResults(game.output.map(c => c.input).join("\n")));
}
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-02T18:00:00Z"));
  game = sandbox();
  game.send("!quiz mode chat");
});
afterEach(() => { game.dispose(); vi.useRealTimers(); });

describe("Roll20 Mod", () => {
  it("transfers Unicode data and records only the sender's first valid answer", () => {
    const input = quiz();
    input.title = "Héllø 🐉";
    importCommands(input, "transfer").reverse().slice(1).reverse().forEach(line => game.send(line));
    game.send("!quiz import commit transfer");
    expect(game.output.at(-1)?.input).toContain("IMPORTED transfer");
    game.send("!quiz start quiz-unit");
    expect(game.output.at(-1)?.input).toContain("Héllø 🐉");
    const links = game.answerLinks();
    expect(links).toHaveLength(4);
    game.send(links[0], "aster");
    expect(game.output.at(-1)?.input).toBe('/w "Aster" Your answer A — d20 has been submitted.');
    game.send(links[1], "aster");
    expect(game.output.at(-1)?.input).toContain("already locked");
    game.send(links[2] + " aster", "mira");
    expect(game.output.at(-1)?.input).toContain("no longer valid");
    const snapshot = read();
    expect(snapshot.answered).toBe(1);
    expect(snapshot.onlinePlayers?.map(player => player.name)).toEqual(["Aster","Mira"]);
    expect(snapshot.correct).toBeNull();
    expect(snapshot.distribution).toBeNull();
    expect(snapshot.answers).toBeUndefined();
  });

  it("rejects malformed or incomplete transfers and GM commands from players", () => {
    const commands = importCommands(quiz(), "test");
    game.send(commands.at(-1)!);
    expect(game.output.at(-1)?.input).toContain("incomplete");
    game.send("!quiz import 1 test 1 1 00000000 invalid");
    game.send("!quiz import commit test");
    expect(game.output.at(-1)?.input).toContain("Checksum mismatch");
    game.send("!quiz start quiz-unit", "aster");
    expect(game.output.at(-1)?.input).toContain("requires a GM");
    expect(game.state.PopQuizV1.session).toBeUndefined();
  });

  it("reveals on expiration and rejects stale cards", () => {
    install();
    const [old] = game.answerLinks();
    vi.advanceTimersByTime(5000);
    expect(game.output.at(-1)?.input).toContain("Correct answer");
    game.send(old, "aster");
    expect(game.output.at(-1)?.input).toContain("Answers are closed");
    game.send("!quiz next");
    game.send(old, "aster");
    expect(game.output.at(-1)?.input).toContain("no longer valid");
    expect(read().index).toBe(1);
  });

  it("preserves active time when paused and recovers after sandbox restart", () => {
    install();
    const [answer] = game.answerLinks();
    vi.advanceTimersByTime(1000);
    game.send("!quiz pause");
    expect(read().remaining).toBe(4000);
    game.restart();
    vi.advanceTimersByTime(9000);
    game.send(answer, "aster");
    expect(game.output.at(-1)?.input).toContain("Answers are closed");
    game.send("!quiz resume");
    vi.advanceTimersByTime(1000);
    game.send(answer, "aster");
    game.restart();
    vi.advanceTimersByTime(3000);
    expect(read().phase).toBe("revealed");
    game.send("!quiz stop");
    const result = read();
    expect(result.answers?.[0].elapsedMs).toBe(2000);
    expect(result.scores[0].points).toBe(1000);
  });

  it("reconstructs an already-expired absolute deadline on ready", () => {
    install();
    vi.setSystemTime(Date.now()+7000);
    game.restart();
    expect(read().phase).toBe("revealed");
  });

  it("automatically advances and retains completed result exports after reset", () => {
    install({ ...defaults, autoAdvance: true });
    vi.advanceTimersByTime(10000);
    expect(read().index).toBe(1);
    vi.advanceTimersByTime(10000);
    expect(read().phase).toBe("completed");
    game.send("!quiz reset");
    game.output.length = 0;
    game.send("!quiz export");
    expect(snapshotSchema.parse(decodeResults(game.output.map(c => c.input).join("\n"))).phase).toBe("completed");
  });

  it("deduplicates control correlations and computes classic, streak, and team rankings", () => {
    install({ ...defaults, mode: "streak", streakBonus: 250, participation: 25, teams: [{ playerId: "aster", name: "Owls" }] });
    game.send(game.answerLinks()[0], "aster");
    game.send(game.answerLinks()[2], "mira");
    game.send("!quiz control next-id next -");
    game.send("!quiz control next-id next -");
    const correct = game.answerLinks().at(-3)!;
    expect(correct).toContain("q2 B");
    game.send(correct,"aster");
    game.send("!quiz stop");
    const result = read();
    expect(result.scores[0]).toMatchObject({ name: "Aster", points: 2300, team: "Owls", longest: 2, accuracy: 100 });
    expect(result.scores[1]).toMatchObject({ name: "Mira", points: 25, incorrect: 1, unanswered: 1 });
  });

  it("rejects a queued dashboard command for a different session", () => {
    install();
    game.send("!quiz control stale stop old-session-id");
    expect(game.output.some(item => item.input.includes("POPQUIZ1 ACK stale error"))).toBe(true);
    expect(read().phase).toBe("open");
  });

  it("applies speed limits and zero points for incorrect answers by default", () => {
    install({ ...defaults, mode: "speed", minPercent: 20, maxPercent: 120 });
    const [right, wrong] = game.answerLinks();
    vi.advanceTimersByTime(2500);
    game.send(right,"aster");
    game.send(wrong,"mira");
    game.send("!quiz reveal");
    expect(read().scores.map(s => s.points)).toEqual([700,0]);
  });

  it("escapes chat HTML and roll expressions", () => {
    const input = quiz();
    input.questions[0].text = '<img src=x onerror=alert(1)> [[1d20]] @{selected|hp}';
    importCommands(input,"test").forEach(line => game.send(line));
    game.send("!quiz start quiz-unit");
    const card = game.output.at(-1)!.input;
    expect(card).toContain("&lt;img");
    expect(card).not.toContain("<img");
    expect(card).not.toContain("[[");
    expect(card).not.toContain("@{");
  });
});
