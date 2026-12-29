import type { CurrentTrendMetric, TrendComparison } from "./currentWeatherTrends";

export default function CurrentWeatherTrend({metric,comparison,available=false}:{metric:CurrentTrendMetric;comparison:TrendComparison|null;available?:boolean}) {
  const names={ceiling:"Ceiling",visibility:"Visibility",temperature:"Temperature"},words={up:"rising",down:"falling",steady:"steady (no meaningful reported change)"},symbols={up:"▲",down:"▼",steady:"▶"};
  if(!comparison)return available?<i className="current-wx-trend" data-tone="neutral" data-trend-metric={metric} role="img" aria-label={names[metric]+" trend unavailable"}>▷</i>:null;
  const description=`${names[metric]} ${words[comparison.direction]}; Ops JSON reported ${comparison.lookbackHours}-hour-window trend; reference sample ${comparison.referenceAt}; JSON updated ${comparison.updatedAt}`;
  return <i className="current-wx-trend" data-tone={comparison.direction} data-trend-metric={metric} role="img" aria-label={description} title={description}>{symbols[comparison.direction]}</i>;
}
