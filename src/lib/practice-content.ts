import { z } from "zod";
import { coachingSkillIdSchema } from "./coaching.ts";

export const practiceModeSchema = z.enum(["quick", "practical", "explain"]);
export const practiceRequestSchema = z.object({
  attemptId: z.uuid(),
  skillId: coachingSkillIdSchema,
  mode: practiceModeSchema,
  variant: z.number().int().min(0).max(7),
}).strict();
export type PracticeRequest = z.infer<typeof practiceRequestSchema>;
export type PracticeProgress = { total: number; recent: { prompt: string | null; correct: boolean; at: string }[] };

export function practiceExercise({ skillId, variant, mode }: PracticeRequest) {
  const n = variant;
  const practical = mode === "practical";
  switch (skillId) {
    case "arithmetic": {
      const a = 24 + n, b = 16 + n;
      return {
        prompt: practical ? `En klasse samler ${a} flasker mandag og ${b} tirsdag. Hvor mange flasker blir det til sammen?`
          : `Hva er ${a} + ${b}?`,
        hint: "Del gjerne tallene opp i tiere og enere.",
        firstStep: `Start med ${a} + ${Math.floor(b / 10) * 10}.`,
        solution: `${a} + ${b} = ${a + b}.`, strategy: "Å dele opp et tall kan gjøre addisjon lettere.",
        answer: a + b,
      };
    }
    case "fractions": {
      const total = 16 + 4 * n;
      return {
        prompt: practical ? `En pizza er delt i ${total} like store biter. Du får en firedel. Hvor mange biter får du?`
          : `Hva er en firedel av ${total}?`,
        hint: "En firedel betyr én av fire like store deler.",
        firstStep: `Del ${total} på 4.`,
        solution: `${total} ÷ 4 = ${total / 4}.`, strategy: "Finn en firedel ved å dele i fire like deler.",
        answer: total / 4,
      };
    }
    case "percent": {
      const total = 80 + 20 * n;
      return {
        prompt: practical ? `En vare koster ${total} kr. Du får 25 % rabatt. Hvor mange kroner er rabatten?`
          : `Hva er 25 % av ${total}?`,
        hint: "25 % er det samme som en firedel.",
        firstStep: `Finn en firedel ved å dele ${total} på 4.`,
        solution: `${total} ÷ 4 = ${total / 4}.`, strategy: "Å kjenne sammenhengen mellom prosent og brøk er nyttig.",
        answer: total / 4,
      };
    }
    case "patterns": {
      const start = 3 + n, step = 4;
      return {
        prompt: practical ? `Et mønster begynner med ${start} brikker og øker med 4 brikker hver gang. Hvor mange er det i det fjerde mønsteret?`
          : `Hvilket tall mangler: ${start}, ${start + step}, ${start + 2 * step}, ___?`,
        hint: "Se på hvor mye tallet øker fra ett ledd til det neste.",
        firstStep: `Legg 4 til ${start + 2 * step}.`,
        solution: `${start + 2 * step} + 4 = ${start + 3 * step}.`, strategy: "Finn endringen mellom leddene før du fortsetter mønsteret.",
        answer: start + 3 * step,
      };
    }
    case "units": {
      const meters = 2 + n;
      return {
        prompt: practical ? `Et tau er ${meters} meter langt. Hvor mange centimeter er det?`
          : `Hvor mange centimeter er ${meters} meter?`,
        hint: "Én meter er 100 centimeter.",
        firstStep: `Multipliser ${meters} med 100.`,
        solution: `${meters} m = ${meters * 100} cm.`, strategy: "Bruk forholdet mellom enhetene når du regner om.",
        answer: meters * 100,
      };
    }
    case "length": {
      const meters = 2 + n, converted = meters * 100, other = converted + (n % 2 ? 30 : -30);
      const largest = Math.max(converted, other);
      return {
        prompt: practical ? `To bånd er ${meters} m og ${other} cm lange. Hvor mange centimeter er det lengste båndet?`
          : `Hva er størst av ${meters} m og ${other} cm? Svar i centimeter.`,
        hint: "Gjør først om begge lengdene til centimeter.",
        firstStep: `${meters} m = ${converted} cm. Sammenlign med den andre lengden.`,
        solution: `Sammenlign ${converted} cm og ${other} cm. Den lengste er ${largest} cm.`, strategy: "Sammenlign lengder ved å bruke samme enhet.",
        answer: largest,
      };
    }
    case "weight": {
      const kilos = 1 + n, converted = kilos * 1000, other = converted + (n % 2 ? 250 : -250);
      const largest = Math.max(converted, other);
      return {
        prompt: practical ? `En pakke veier ${kilos} kg og en annen ${other} g. Hvor mange gram veier den tyngste?`
          : `Hva er størst av ${kilos} kg og ${other} g? Svar i gram.`,
        hint: "Gjør først om begge vektene til gram.",
        firstStep: `${kilos} kg = ${converted} g. Sammenlign med den andre vekten.`,
        solution: `Sammenlign ${converted} g og ${other} g. Den tyngste er ${largest} g.`, strategy: "Sammenlign vekter ved å bruke samme enhet.",
        answer: largest,
      };
    }
    case "volume": {
      const liters = 2 + n, converted = liters * 1000, other = converted + (n % 2 ? 400 : -400);
      const largest = Math.max(converted, other);
      return {
        prompt: practical ? `En beholder inneholder ${liters} liter og en annen ${other} ml. Hvor mange milliliter er det i den fulleste?`
          : `Hva er størst av ${liters} liter og ${other} ml? Svar i milliliter.`,
        hint: "Gjør først om begge volumene til milliliter.",
        firstStep: `${liters} liter = ${converted} ml. Sammenlign med det andre volumet.`,
        solution: `Sammenlign ${converted} ml og ${other} ml. Det største volumet er ${largest} ml.`, strategy: "Sammenlign volum ved å bruke samme enhet.",
        answer: largest,
      };
    }
    case "duration": {
      const hours = 1 + n, converted = hours * 60, other = converted + (n % 2 ? 15 : -15);
      const largest = Math.max(converted, other);
      return {
        prompt: practical ? `En aktivitet varer i ${hours} ${hours === 1 ? "time" : "timer"} og en annen i ${other} minutter. Hvor mange minutter varer den lengste?`
          : `Hva er lengst av ${hours} ${hours === 1 ? "time" : "timer"} og ${other} minutter? Svar i minutter.`,
        hint: "Gjør først om begge varighetene til minutter.",
        firstStep: `${hours} ${hours === 1 ? "time" : "timer"} = ${converted} minutter. Sammenlign med den andre varigheten.`,
        solution: `Sammenlign ${converted} og ${other} minutter. Den lengste varer ${largest} minutter.`, strategy: "Sammenlign varighet ved å bruke samme tidsenhet.",
        answer: largest,
      };
    }
    case "geometry": {
      const length = 5 + n, width = 3;
      return {
        prompt: practical ? `En rektangulær hage er ${length} m lang og ${width} m bred. Hva er arealet i kvadratmeter?`
          : `Et rektangel er ${length} cm langt og ${width} cm bredt. Hva er arealet i kvadratcentimeter?`,
        hint: "Arealet av et rektangel er lengde multiplisert med bredde.",
        firstStep: `Multipliser ${length} med ${width}.`,
        solution: `${length} × ${width} = ${length * width}.`, strategy: "Finn arealet ved å multiplisere lengde med bredde.",
        answer: length * width,
      };
    }
    case "scale": {
      const cm = 2 + n;
      return {
        prompt: practical ? `På et kart tilsvarer 1 cm 5 km. Hvor mange kilometer tilsvarer ${cm} cm?`
          : `I en målestokk tilsvarer 1 cm 5 km. Hvor mange kilometer tilsvarer ${cm} cm?`,
        hint: "Hver centimeter tilsvarer like mange kilometer.",
        firstStep: `Multipliser ${cm} med 5.`,
        solution: `${cm} × 5 = ${cm * 5} km.`, strategy: "Bruk forholdet for én enhet til å finne flere.",
        answer: cm * 5,
      };
    }
    case "practical": {
      const count = 3 + n, price = 12;
      return {
        prompt: practical ? `En billett koster ${price} kr. Hva koster ${count} billetter til sammen? Svar i kroner.`
          : `Hva koster ${count} varer når hver koster ${price} kr? Svar i kroner.`,
        hint: "Prisen er den samme for hver vare.",
        firstStep: `Multipliser ${count} med ${price}.`,
        solution: `${count} × ${price} = ${count * price} kr.`, strategy: "Multipliser antall med pris per stykk.",
        answer: count * price,
      };
    }
    case "statistics": {
      const middle = 5 + n;
      return {
        prompt: practical ? `Tre kast gir ${middle - 2}, ${middle} og ${middle + 2} poeng. Hva er gjennomsnittet?`
          : `Hva er gjennomsnittet av ${middle - 2}, ${middle} og ${middle + 2}?`,
        hint: "Legg sammen verdiene og del på hvor mange verdier det er.",
        firstStep: `Legg sammen ${middle - 2}, ${middle} og ${middle + 2}.`,
        solution: `(${middle - 2} + ${middle} + ${middle + 2}) ÷ 3 = ${middle}.`, strategy: "Legg sammen verdiene og del på antallet.",
        answer: middle,
      };
    }
    case "probability": {
      const red = 2 + n;
      return {
        prompt: practical ? `En pose har ${red} røde og ${10 - red} blå kuler. Du trekker én kule tilfeldig. Hvor mange prosent er sjansen for en rød kule?`
          : `Hva er sannsynligheten i prosent for rødt når ${red} av 10 kuler er røde?`,
        hint: "Finn andelen røde kuler av alle kulene og gjør den om til prosent.",
        firstStep: `Det er ${red} røde kuler av 10 totalt.`,
        solution: `${red}/10 = ${red * 10} %.`, strategy: "Sammenlign antall gunstige utfall med antall mulige utfall.",
        answer: red * 10,
      };
    }
    case "charts": {
      const a = 2 + n, b = 4 + n, c = 6 + n;
      return {
        prompt: `${practical ? "Diagrammet viser antall bøker lest av tre grupper." : "Les søylediagrammet nedenfor."}\nA: ${"■".repeat(a)} (${a})\nB: ${"■".repeat(b)} (${b})\nC: ${"■".repeat(c)} (${c})\nHva er gjennomsnittet av de tre verdiene?`,
        hint: "Les av alle tre søylene. Legg sammen verdiene og del på tre.",
        firstStep: `Legg sammen ${a}, ${b} og ${c}.`,
        solution: `(${a} + ${b} + ${c}) ÷ 3 = ${b}.`, strategy: "Les av alle verdiene før du finner gjennomsnittet.",
        answer: b,
      };
    }
  }
}

export function checkPracticeAnswer(answer: string, expected: number) {
  const normalized = answer.trim().replace(",", ".");
  if (!/^[+-]?\d+(?:\.\d+)?$/u.test(normalized)) return null;
  return Number(normalized) === expected;
}
