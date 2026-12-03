import WeatherIcon from "./WeatherIcon";
import type { FutureWxEvent } from "./futureWxEvents";

export default function FutureWxCard({rows,empty,retained,nightAt}:{
  rows:FutureWxEvent[]; empty:string|null; retained:boolean; nightAt:(iso:string)=>boolean
}) {
  return <article className="forecast-card panel future-wx-card">
    <div className="panel-title">
      <span>FUTURE WX <small>UPCOMING · ZULU</small></span>
      {retained&&<b className="future-wx-retained">LAST AVAILABLE</b>}
    </div>
    <div className="future-wx-list">
      {rows.map(r=><div key={r.id} className="future-wx-event" data-tone={r.tone}>
        <span className="future-wx-icon" aria-hidden="true">
          {r.windIcon?<span className="future-wx-wind">💨</span>:<WeatherIcon condition={r.theme} codes={r.codes} night={nightAt(new Date(r.start).toISOString())}/>}
        </span>
        <div className="future-wx-copy">
          <span className="future-wx-stamp">{r.stamp}</span>
          <strong>{r.label}</strong>
          {r.detail&&<span className="future-wx-detail">{r.detail}</span>}
        </div>
      </div>)}
      {empty&&<div className="forecast-empty">{empty}</div>}
    </div>
  </article>;
}
