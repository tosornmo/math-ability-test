import { describe, expect, it } from "vitest";
import { coachingSkills } from "../src/lib/coaching";
import { checkPracticeAnswer, practiceExercise, practiceRequestSchema } from "../src/lib/practice-content";

const attemptId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

describe("practice exercises", () => {
  it("generates every supported topic and variant with independently checked answers", () => {
    const expected = [
      [40, 42, 44, 46, 48, 50, 52, 54],
      [4, 5, 6, 7, 8, 9, 10, 11],
      [20, 25, 30, 35, 40, 45, 50, 55],
      [15, 16, 17, 18, 19, 20, 21, 22],
      [200, 300, 400, 500, 600, 700, 800, 900],
      [200, 330, 400, 530, 600, 730, 800, 930],
      [1000, 2250, 3000, 4250, 5000, 6250, 7000, 8250],
      [2000, 3400, 4000, 5400, 6000, 7400, 8000, 9400],
      [60, 135, 180, 255, 300, 375, 420, 495],
      [15, 18, 21, 24, 27, 30, 33, 36],
      [10, 15, 20, 25, 30, 35, 40, 45],
      [36, 48, 60, 72, 84, 96, 108, 120],
      [5, 6, 7, 8, 9, 10, 11, 12],
      [20, 30, 40, 50, 60, 70, 80, 90],
      [4, 5, 6, 7, 8, 9, 10, 11],
    ];
    for (const [index, skill] of coachingSkills.entries()) {
      for (const mode of ["quick", "practical", "explain"] as const) {
        const prompts = new Set<string>();
        for (const [variant, answer] of expected[index].entries()) {
          const exercise = practiceExercise({ attemptId, skillId: skill.id, mode, variant });
          expect(exercise.answer, `${skill.id} ${mode} ${variant}`).toBe(answer);
          expect(exercise.prompt).toBeTruthy();
          prompts.add(exercise.prompt);
          expect(exercise.hint).toBeTruthy();
          expect(exercise.firstStep).toBeTruthy();
          expect(exercise.solution).toContain(String(exercise.answer));
          expect(checkPracticeAnswer(String(exercise.answer), exercise.answer)).toBe(true);
          expect(checkPracticeAnswer(String(exercise.answer + 1), exercise.answer)).toBe(false);
        }
        expect(prompts.size).toBe(8);
      }
    }
  });

  it("uses different contexts and non-repeating variants within a topic", () => {
    const input = { attemptId, skillId: "length" as const, variant: 1 };
    const quick = practiceExercise({ ...input, mode: "quick" });
    const practical = practiceExercise({ ...input, mode: "practical" });
    expect(quick.prompt).not.toBe(practical.prompt);
    expect(quick.answer).toBe(practical.answer);
    expect(practiceExercise({ ...input, variant: 2, mode: "quick" }).answer).not.toBe(quick.answer);
  });

  it("accepts Norwegian numeric notation and rejects units, blanks and non-numeric forms", () => {
    expect(checkPracticeAnswer(" 12,0 ", 12)).toBe(true);
    expect(checkPracticeAnswer("12.0", 12)).toBe(true);
    expect(checkPracticeAnswer("12 cm", 12)).toBeNull();
    expect(checkPracticeAnswer("", 0)).toBeNull();
    expect(checkPracticeAnswer("1e2", 100)).toBeNull();
  });

  it("rejects unknown topics and tampered variants", () => {
    expect(practiceRequestSchema.safeParse({ attemptId, skillId: "unknown", mode: "quick", variant: 0 }).success).toBe(false);
    expect(practiceRequestSchema.safeParse({ attemptId, skillId: "length", mode: "quick", variant: 8 }).success).toBe(false);
  });
});
