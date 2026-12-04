import WeatherIcon from "./WeatherIcon";
import type { FutureWxEvent } from "./futureWxEvents";

// Style the category, not the rest of a hazard label or the forecast time.
function colorFlightCategory(text:string) {
  const prefix=/^(PSBL )?(VFR|MVFR|IFR|LIFR)(?= |$)/.exec(text);
  if(!prefix)return text;
  return <>{prefix[1]}<span className="future-wx-category" data-category={prefix[2]}>{prefix[2]}</span>{text.slice(prefix[0].length)}</>;
}

export default function FutureWxCard({rows,empty,retained,nightAt}:{
  rows:FutureWxEvent[]; empty:string|null; retained:boolean; nightAt:(iso:string)=>boolean
}) {
  return <article className="forecast-card panel future-wx-card">
    <div className="panel-title">
      <span>FUTURE WX <small>UPCOMING · ZULU</small></span>
      {retained&&<b className="future-wx-retained">LAST AVAILABLE</b>}
    </div>
    <div className="future-wx-list">
      {rows.map(r=><div key={r.id} className="future-wx-event" data-tone={r.tone} data-board-hazard={r.boardTop||undefined}>
        <span className="future-wx-stamp">{r.stamp.split("–").map((part,index)=><span key={index}>{index?"–":""}{colorFlightCategory(part)}</span>)}</span>
        <span className="future-wx-icon" aria-hidden="true">
          {r.windIcon?<span className="future-wx-wind">💨</span>:<WeatherIcon condition={r.theme} codes={r.codes} night={nightAt(new Date(r.start).toISOString())}/>}
        </span>
        <div className="future-wx-copy">
          <strong>{colorFlightCategory(r.label)}</strong>
          {(r.windLabel||r.detail)&&<span className="future-wx-detail">
            {r.windLabel&&<span className="future-wx-surface-wind" data-significant={r.windSignificant}>{r.windLabel}</span>}
            {r.windLabel&&r.detail&&" · "}{r.detail.split(" · ").map((part,index)=>{
              const metric=r.metrics?.find(m=>m.text===part);
              return <span key={index}>{index>0&&" · "}{metric?<span className="future-wx-metric" data-metric={metric.kind}
                data-category={metric.category} title={metric.category==="UNAVAILABLE"?undefined:metric.category}>{part}</span>:colorFlightCategory(part)}</span>;
            })}
          </span>}
        </div>
      </div>)}
      {empty&&<div className="forecast-empty">{empty}</div>}
    </div>
  </article>;
}
