import type { QuestionChartData } from "@/lib/question-chart";

const colors = ["#245c4e", "#b56122", "#365fa0", "#854f91"];
const number = (value: number) => value.toLocaleString("nb-NO", { maximumFractionDigits: 2 });

export function QuestionChart({ chart }: { chart: QuestionChartData }) {
  const width = 480;
  const height = 270 + chart.series.length * 24;
  const left = 55;
  const top = 20;
  const plotHeight = 210;
  const slot = (width - left - 15) / chart.categories.length;
  const totals = chart.categories.map((_, i) => chart.series.reduce((sum, series) => sum + series.values[i], 0));
  const max = Math.max(1, ...totals);
  const rawStep = max / 4;
  const unit = 10 ** Math.max(1, Math.floor(Math.log10(rawStep)));
  const step = unit * (rawStep <= unit ? 1 : rawStep <= 2 * unit ? 2 : rawStep <= 5 * unit ? 5 : 10);
  const intervals = Math.ceil(max / step);
  const ceiling = intervals * step;
  const scale = plotHeight / ceiling;
  const description = chart.categories.map((category, i) =>
    `${category}: ${chart.series.map((series) => `${series.name} ${number(series.values[i])}`).join(", ")} ${chart.unit}`,
  ).join(". ");
  return <span className="question-chart" role="img" aria-label={`${chart.title}. ${description}.`}>
    <span className="chart-title" aria-hidden="true">{chart.title} ({chart.unit})</span>
    <span className="chart-legend" aria-hidden="true">{chart.series.map((series, i) =>
      <span key={series.name}><span style={{ backgroundColor: colors[i] }} className="chart-swatch" />{i + 1}: {series.name}</span>,
    )}</span>
    <span className="chart-scroll" aria-hidden="true">
      <svg viewBox={`0 0 ${width} ${height}`} focusable="false" style={chart.categories.length > 4 ? { minWidth: chart.categories.length * 85 } : undefined}>
        {Array.from({ length: intervals + 1 }, (_, index) => {
          const value = step * index;
          const y = top + plotHeight - value * scale;
          return <g key={index}><line x1={left} x2={width - 10} y1={y} y2={y} stroke="#dde3d8" />
            <text x={left - 8} y={y + 5} textAnchor="end">{number(value)}</text></g>;
        })}
        {chart.categories.map((category, i) => {
          let bottom = top + plotHeight;
          return <g key={category}>
            {chart.series.map((series, j) => {
              const value = series.values[i];
              const barHeight = value * scale;
              bottom -= barHeight;
              return <g key={series.name}>
                <rect x={left + slot * (i + 0.2)} y={bottom} width={slot * 0.6} height={barHeight} fill={colors[j]} stroke="white" />
                {barHeight >= 22 && <text x={left + slot * (i + 0.5)} y={bottom + barHeight / 2 + 5} textAnchor="middle" fill="white">{j + 1}</text>}
              </g>;
            })}
            <text x={left + slot * (i + 0.5)} y={top + plotHeight + 24} textAnchor="middle">{category}</text>
            {chart.series.map((series, j) => <text key={series.name}
              x={left + slot * (i + 0.5)} y={top + plotHeight + 49 + j * 24} textAnchor="middle">
              {number(series.values[i])}
            </text>)}
          </g>;
        })}
      </svg>
    </span>
    <span className="small muted" aria-hidden="true">Verdiene under hver søyle følger rekkefølgen i tegnforklaringen.</span>
  </span>;
}
