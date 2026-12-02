import { describe, expect, it } from "vitest";
import { checksum, controlSchema, decodeResults, importCommands } from "../packages/protocol/index";
import { publishedSchema, questionSchema, quizSchema } from "../packages/schemas/index";
import { generationSchema } from "../apps/api/src/ai";
import { roll20Campaign } from "../apps/browser-extension/src/adapter";
import { serverOrigin } from "../apps/browser-extension/src/types";
import { demoQuizzes } from "../prisma/demo";

describe("shared validation", () => {
  it("validates all fifty demo questions and rejects duplicate question IDs", () => {
    expect(demoQuizzes.map(demo => quizSchema.parse(demo).questions.length)).toEqual([10,10,10,10,10]);
    const quiz = demoQuizzes[0];
    expect(quizSchema.safeParse({ ...quiz, questions: [quiz.questions[0],quiz.questions[0]] }).success).toBe(false);
  });
  it("rejects incomplete or ambiguous generated options, invalid URLs, and unknown fields", () => {
    const q = demoQuizzes[0].questions[0];
    for (const patch of [{ options:["one","ONE","three","four"] }, { options:["one","two","three"] },
      { correct:"E" }, { image:"javascript:alert(1)" }, { points:0 }, { unexpected:true }]) {
      expect(questionSchema.safeParse({ ...q, ...patch }).success).toBe(false);
    }
    expect(generationSchema.safeParse({ topic: "", count: 100 }).success).toBe(false);
    expect(publishedSchema.safeParse({ ...demoQuizzes[0], id:"x", questions:[] }).success).toBe(false);
  });
  it("handles result retries and rejects missing or corrupted chunks", () => {
    const payload = "%7B%22example%22%3A1%7D";
    const tag = "POPQUIZ1 RESULT id ";
    const first = tag + "1 2 " + checksum(payload) + " " + payload.slice(0,8);
    const second = tag + "2 2 " + checksum(payload) + " " + payload.slice(8);
    expect(decodeResults([second,first,second].join("\n"))).toEqual({ example:1 });
    expect(() => decodeResults(first)).toThrow("Incomplete");
    expect(() => decodeResults(first + "\n" + second + "a")).toThrow("checksum");
  });
  it("encodes imports with only the transfer alphabet and bounds total blocks", () => {
    const commands = importCommands({ title:"雪! <br> [[1d20]]" }, "transfer");
    expect(commands[0]).toMatch(/^!quiz import 1 transfer 1 1 [a-f0-9]{8} [%\w.~*-]+$/);
    expect(commands.at(-1)).toBe("!quiz import commit transfer");
    expect(() => importCommands("😀".repeat(40000), "transfer")).toThrow("size");
    expect(() => importCommands({}, "bad id")).toThrow();
  });
  it("validates controls and restricts campaign and API origin detection", () => {
    expect(controlSchema.safeParse({ action:"start" }).success).toBe(false);
    expect(controlSchema.safeParse({ action:"pause", arbitrary:"script" }).success).toBe(false);
    expect(controlSchema.safeParse({ action:"start", quizId:"v1" }).success).toBe(true);
    expect(roll20Campaign("https://app.roll20.net/editor/?campaignid=42")).toBe("42");
    expect(roll20Campaign("https://app.roll20.net.example/editor/?campaignid=42")).toBeNull();
    expect(serverOrigin("http://localhost:8080")).toBe("http://localhost:8080");
    expect(() => serverOrigin("https://secret@quiz.example")).toThrow();
    expect(() => serverOrigin("http://quiz.example")).toThrow();
  });
});
