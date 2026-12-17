type Point = { id: string; submittedAt: Date; score: number; total: number };

function dateLabel(date: Date) {
  return date.toLocaleDateString("nb-NO", { dateStyle: "medium", timeZone: "Europe/Oslo" });
}

export function ProgressChart({ history }: { history: Point[] }) {
  const chronological = [...history].reverse();
  const points = chronological.map((attempt, index) => ({
    x: chronological.length === 1 ? 320 : 8 + index * 624 / (chronological.length - 1),
    y: 8 + (1 - attempt.score / attempt.total) * 184,
    id: attempt.id,
  }));
  return <figure className="progress-chart">
    <div className="progress-chart-body">
      <div className="progress-chart-axis" aria-hidden="true">
        {[100, 75, 50, 25, 0].map((value) => <span key={value}>{value} %</span>)}
      </div>
      <svg viewBox="0 0 640 200" preserveAspectRatio="none" aria-hidden="true" focusable="false">
        {[8, 54, 100, 146, 192].map((y) => <line key={y} x1="8" x2="632" y1={y} y2={y} className="progress-grid-line" />)}
        {points.length > 1 && <polyline points={points.map((point) => `${point.x},${point.y}`).join(" ")} className="progress-line" />}
        {points.map((point) => <circle key={point.id} cx={point.x} cy={point.y} r="4" className="progress-point" />)}
      </svg>
    </div>
    <div className="progress-chart-dates" aria-hidden="true"><span>{dateLabel(chronological[0].submittedAt)}</span>
      {chronological.length > 1 && <span>{dateLabel(chronological[chronological.length - 1].submittedAt)}</span>}</div>
    <figcaption className="muted small">Alle leverte prøver, fra eldste til nyeste. Avstanden mellom punktene viser rekkefølge, ikke tiden mellom prøvene. Eksakte resultater finnes i listen nedenfor.</figcaption>
  </figure>;
}
