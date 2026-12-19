import { isCorrect, validAnswer, type Answer, type Question } from "../../../lib/questions";
import { QuestionChart } from "./question-chart";

type ReviewItem = {
  position: number;
  question: Question;
  answer: Answer | null;
  isCorrect: boolean | null;
};

function unanswered(answer: Answer | null) {
  return answer === null || answer === "" || (Array.isArray(answer) && answer.length === 0);
}

function AnswerValue({ question, answer }: { question: Question; answer: Answer | null }) {
  if (unanswered(answer)) return <p>Ikke besvart</p>;
  if (answer === null || !validAnswer(question, answer)) throw new Error(`Invalid saved answer for ${question.id}.`);
  if (question.type === "text") return <p className="review-text-answer">{answer}</p>;
  const ids = typeof answer === "string" ? [answer] : answer;
  const options = ids.map((id) => {
    const option = question.options.find((option) => option.id === id);
    if (!option) throw new Error(`Unknown saved alternative for ${question.id}.`);
    return <li key={id}><span>{option.label}</span>{option.chart && <QuestionChart chart={option.chart} />}</li>;
  });
  return question.type === "order" ? <ol className="review-values">{options}</ol> : <ul className="review-values">{options}</ul>;
}

function ReviewCard({ item }: { item: ReviewItem & { correct: boolean } }) {
  const { question, answer, correct } = item;
  const expected = question.type === "text" ? question.correct[0] : question.correct;
  return <article className="card review-card">
    <div className="question-meta">
      <span className={`review-status ${correct ? "review-correct" : "review-incorrect"}`}>
        {correct ? "Riktig svar" : unanswered(answer) ? "Ikke besvart" : "Feil svar"}
      </span>
      <span className="badge">{question.category}</span>
    </div>
    <h3>Oppgave {item.position + 1}: {question.prompt}</h3>
    {question.chart && <QuestionChart chart={question.chart} />}
    <div className={`review-answers ${correct ? "review-answers-single" : ""}`}>
      <div className={`review-answer ${correct ? "review-correct" : "review-incorrect"}`}>
        <h4>Ditt svar</h4><AnswerValue question={question} answer={answer} />
      </div>
      {!correct && <div className="review-answer review-correct">
        <h4>Riktig svar</h4><AnswerValue question={question} answer={expected} />
      </div>}
    </div>
    {question.explanation && <p className="review-explanation"><strong>Forklaring: </strong>{question.explanation}</p>}
  </article>;
}

export function AnswerReview({ items, score }: { items: ReviewItem[]; score: number | null }) {
  const evaluated = items.map((item) => ({ ...item, correct: item.isCorrect ?? isCorrect(item.question, item.answer) }));
  const wrong = evaluated.filter((item) => !item.correct);
  const correct = evaluated.filter((item) => item.correct);
  const discrepancy = score !== null && correct.length !== score;
  return <section className="answer-review" aria-labelledby="answer-review-heading">
    <h2 id="answer-review-heading">Se gjennom svarene dine</h2>
    {discrepancy && <p className="notice" role="status">Gjennomgangen avviker fra den lagrede poengsummen.
      Eldre svar uten lagret retting vurderes med dagens rettingsregler. Den lagrede poengsummen er ikke endret.</p>}
    {wrong.length ? <>
      <p className="muted">Her er oppgavene du svarte feil på eller ikke besvarte. Ditt svar vises i rødt og riktig svar i grønt.</p>
      <div className="review-list">{wrong.map((item) => <ReviewCard key={item.position} item={item} />)}</div>
    </> : <p className="notice review-correct">Alle svarene dine var riktige. Godt jobbet!</p>}
    {correct.length > 0 && <details className="review-correct-details">
      <summary>Riktige svar ({correct.length})</summary>
      <div className="review-list">{correct.map((item) => <ReviewCard key={item.position} item={item} />)}</div>
    </details>}
  </section>;
}
