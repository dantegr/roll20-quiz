import { afterEach, expect, it, vi } from "vitest";
import { generateQuiz, generationSchema } from "../apps/api/src/ai";

const request = generationSchema.parse({
  topic: "Dice", count: 1, instructions: "", language: "English", audience: "New players",
  reference: "A d20 has twenty sides.", difficulty: "Easy", seconds: 20, points: 400,
});
const question = { text:"How many sides does a d20 have?", options:["20","12","10","8"], correct:"A",
  explanation:"A d20 is a twenty-sided die.", difficulty:"Easy", source:null };
function mock(questions: unknown[], status = "completed") {
  vi.stubEnv("OPENAI_API_KEY","test-key");
  const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    expect(body.store).toBe(false);
    expect(body.text.format).toMatchObject({ type:"json_schema", name:"quiz_questions", strict:true });
    return new Response(JSON.stringify({
      status,
      output:[{ type:"message", content:[{ type:"output_text", text:JSON.stringify({questions}) }] }],
    }), { headers:{ "Content-Type":"application/json" } });
  });
  vi.stubGlobal("fetch",fetch);
  return fetch;
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("requests structured quiz output and applies host-configured timing and points", async () => {
  const fetch = mock([question]);
  const [result] = await generateQuiz(request);
  expect(fetch).toHaveBeenCalledOnce();
  expect(result).toMatchObject({ source:"", correct:"A", seconds:20, points:400 });
});
it("rejects malformed, ambiguous, or incomplete model output", async () => {
  mock([{ ...question, options:["20","20","10","8"] }]);
  await expect(generateQuiz(request)).rejects.toThrow();
  mock([{ ...question, explanation:"  " }]);
  await expect(generateQuiz(request)).rejects.toThrow("explanation");
  mock([question], "incomplete");
  await expect(generateQuiz(request)).rejects.toThrow("Unexpected number");
});
