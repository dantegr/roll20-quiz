import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaults, publishedSchema, snapshotSchema } from "../packages/schemas/index";
import { decodeResults, importCommands } from "../packages/protocol/index";
import { demoQuizzes } from "../prisma/demo";
import { sandbox } from "./sandbox";

let game: ReturnType<typeof sandbox>;
beforeEach(() => {
  vi.useFakeTimers();
  game = sandbox();
});
afterEach(() => { game.dispose(); vi.useRealTimers(); });
function start(settings = defaults) {
  const quiz = publishedSchema.parse({
    ...demoQuizzes[0], id:"two-questions", settings,
    questions:demoQuizzes[0].questions.slice(0,2).map(question => ({ ...question, seconds:5, explanation:"Explanation after reveal" })),
  });
  importCommands(quiz,"handout-test").forEach(command => game.send(command));
  game.send("!quiz start two-questions");
}

it("creates one shared read-only Journal handout, repairs permissions and recreates it after deletion", () => {
  const id = game.state.PopQuizV1.handoutId;
  expect(game.handouts.get(id)?.data).toMatchObject({ name:"PopQuiz — Live Quiz", inplayerjournals:"all", controlledby:"", archived:false });
  expect(game.notes()).toContain("Waiting for the GM");
  game.handouts.get(id)!.set({ controlledby:"aster", inplayerjournals:"", archived:true });
  game.send("!quiz handout repair","aster");
  expect(game.handouts.get(id)?.data.controlledby).toBe("aster");
  game.send("!quiz handout repair");
  expect(game.handouts.get(id)?.data.controlledby).toBe("");
  game.restart();
  expect([...game.handouts.keys()]).toEqual([id]);
  game.deleteHandout();
  expect(game.state.PopQuizV1.handoutId).not.toBe(id);
  expect(game.handouts.size).toBe(1);
});

it("uses native Journal links and one private answer per player across display modes", () => {
  start();
  const original = game.notes();
  expect(original).toContain('href="`!quiz answer ');
  expect(original).not.toContain("Explanation after reveal");
  expect(game.journalLinks()).toHaveLength(4);
  expect(game.output.some(item => item.input.startsWith("/direct"))).toBe(false);
  const old = game.journalLinks()[0];
  game.send(old,"gm");
  expect(game.output.at(-1)?.input).toContain("Only participating");
  game.send(old,"aster");
  expect(game.output.at(-1)?.input).toContain('/w "Aster" Your answer A');
  expect(game.notes()).toBe(original);
  game.send("!quiz mode hybrid");
  game.send(game.answerLinks()[1],"aster");
  expect(game.output.at(-1)?.input).toContain("already locked");
  game.send("!quiz next");
  game.send(old,"mira");
  expect(game.output.at(-1)?.input).toContain("no longer valid");
  expect(game.notes()).toContain("Question 2 of 2");
  game.send("!quiz mode chat");
  expect(game.journalLinks()).toHaveLength(0);
});

it("hides answers after the deadline until reveal and publishes the podium after stop", () => {
  start({ ...defaults, revealOnTimeout:false });
  const answer = game.journalLinks()[0];
  game.send(answer,"aster");
  vi.advanceTimersByTime(5000);
  expect(game.notes()).toContain("Time is up");
  expect(game.journalLinks()).toHaveLength(0);
  expect(game.notes()).not.toContain("Explanation after reveal");
  game.output.length = 0;
  game.send("!quiz bridge closed-status");
  const closed = snapshotSchema.parse(decodeResults(game.output.map(c => c.input).join("\n")));
  expect(closed).toMatchObject({ phase:"closed", correct:null, distribution:null });
  expect(closed.scores.every(score => score.points === 0)).toBe(true);
  game.send(answer,"mira");
  expect(game.output.at(-1)?.input).toContain("Answers are closed");
  game.send("!quiz reveal");
  expect(game.notes()).toContain("100% correct");
  expect(game.notes()).toContain("Explanation after reveal");
  game.send("!quiz stop");
  expect(game.notes()).toContain("Final podium");
  expect(game.notes()).toContain("100% accuracy");
});

it("keeps the active handout and answers through reconnect and sandbox restart", () => {
  start({ ...defaults, revealWhenAllAnswered:true });
  const [answer] = game.journalLinks();
  game.online("off",true);
  game.send(answer,"aster");
  expect(game.state.PopQuizV1.session.players.$aster.accountId).toBe("account-aster");
  game.online("aster",false);
  game.restart();
  game.online("aster",true);
  game.send(answer,"aster");
  expect(game.output.at(-1)?.input).toContain("already locked");
  game.send(answer,"mira");
  expect(game.journalLinks()).toHaveLength(4);
  game.send(answer,"off");
  expect(game.notes()).toContain("Answer revealed");
});

it("escapes untrusted Journal markup and keeps a multiline choice inside one private whisper", () => {
  const quiz = publishedSchema.parse({
    ...demoQuizzes[0], id:"escaped", questions:[{
      ...demoQuizzes[0].questions[0], text:'<img src=x onerror="bad">', options:["Test\n!other-command","d4","d8","d12"],
    }],
  });
  importCommands(quiz,"escape-test").forEach(command => game.send(command));
  game.send("!quiz start escaped");
  expect(game.notes()).not.toContain("<img");
  expect(game.notes()).toContain("&lt;img");
  game.send(game.journalLinks()[0],"aster");
  expect(game.output.at(-1)?.input).toContain('/w "Aster" Your answer A');
  expect(game.output.at(-1)?.input).not.toContain("\n");
});
