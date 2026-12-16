import WeatherIcon, { WindDetailLabel, WindSymbol, resolveWeatherIconFamily, squallPrecipitationCodes } from "./WeatherIcon";
import type { FutureWxEvent } from "./futureWxEvents";

// Style the category, not the rest of a hazard label or the forecast time.
function colorFlightCategory(text:string) {
  if(text.includes(" · "))return text.split(" · ").map((segment,index)=><Fragment key={index}>{index>0&&" · "}{colorFlightCategory(segment)}</Fragment>);
  const prefix=/^(PSBL )?(VFR|MVFR|IFR|LIFR)(?= |$)/.exec(text);
  if(!prefix)return text;
  return <>{prefix[1]}<span className="future-wx-category" data-category={prefix[2]}>{prefix[2]}</span>{text.slice(prefix[0].length)}</>;
}

import { Fragment } from "react";

function metricPart(metric:NonNullable<FutureWxEvent["metrics"]>[number]){
  return <span className="future-wx-metric" data-metric={metric.kind} data-category={metric.category}
    title={metric.category==="UNAVAILABLE"?undefined:metric.category}>{metric.text}</span>;
}

const detailParts=(row:FutureWxEvent)=>row.detail.split(" · ").filter(part=>part&&part!=="TEMPO"&&part!=="PROB"+row.probability);

function forecastStamp(row:FutureWxEvent) {
  const marker=[row.probability!==undefined?"PROB"+row.probability:"",row.temporary?"TEMPO":""].filter(Boolean).join(" ");
  const title=[row.probability!==undefined?row.probability+"% chance":"",row.temporary?"Temporary conditions":""].filter(Boolean).join(" · ");
  return <span className="future-wx-stamp">
    {marker&&<b className="future-wx-qualifier" title={title}>{marker}</b>}
    {(row.quietSummary?[row.stamp]:row.stamp.split("–")).map((part,index)=><span key={index}>{index?"–":""}{colorFlightCategory(part)}</span>)}
    {row.stampNote&&<small className="future-wx-stamp-note">{row.stampNote}</small>}
  </span>;
}

// A mixed forecast keeps its primary weather pictogram. Put the wind
// symbol on the relevant detail only when the icon column is already in use.
const squallWithPrecipitation=(row:FutureWxEvent)=>squallPrecipitationCodes(row.theme,row.codes);
const windHeadline=(row:FutureWxEvent)=>!row.codes?.length&&Boolean(row.windIcon||row.shearLabel);
const windDetail=(row:FutureWxEvent)=>!windHeadline(row)&&resolveWeatherIconFamily(row.theme,row.codes)!=="squall";
const showWindDetail=(row:FutureWxEvent)=>Boolean(squallWithPrecipitation(row))||windDetail(row);
const squallDetail=(row:FutureWxEvent,label:string)=>!row.windLabel&&!row.shearLabel&&squallWithPrecipitation(row)
  ? label.match(/\bSQUALLS?\b/i)?.[0] || null : null;
function forecastLabel(row:FutureWxEvent,label:string,color=false) {
  const detail=squallDetail(row,label);
  return detail?<WindDetailLabel text={label} detail={detail} />:color?colorFlightCategory(label):label;
}
function surfaceWind(row:FutureWxEvent){
  const mark=!row.shearLabel&&(squallWithPrecipitation(row)||(row.windSignificant||row.windIcon)&&windDetail(row));
  return <span className="future-wx-surface-wind" data-significant={row.windSignificant}>
    {mark&&<WindSymbol className="wind-label-symbol" />}{row.windLabel}
  </span>;
}

export default function FutureWxCard({rows,empty,recoveryStatus,retained,nightAt,temperatureAt}:{
  rows:FutureWxEvent[]; empty:string|null; recoveryStatus?:string; retained:boolean; nightAt:(iso:string)=>boolean; temperatureAt:(row:FutureWxEvent)=>number|null
}) {
  const iconFor=(row:FutureWxEvent)=>windHeadline(row)
    ? <WindSymbol className="future-wx-wind" />
    : <WeatherIcon forecastShowerCloud condition={row.theme} codes={squallWithPrecipitation(row)??row.codes} night={nightAt(new Date(row.start).toISOString())}/>;
  const lines=rows.reduce((count,row)=>count+1+(row.tempo?.length??0)+(row.chances?.length??0),0);
  return <article className="forecast-card panel future-wx-card">
    <div className="panel-title">
      <span>FUTURE WX <small className={recoveryStatus?"future-wx-recovery-status":undefined}>MEMPHIS LOCAL{recoveryStatus&&" · "+recoveryStatus}</small></span>
      {retained&&<b className="future-wx-retained">LAST AVAILABLE</b>}
    </div>
    <div className="future-wx-list" data-density={lines>3?"compact":undefined}>
      {rows.map(r=>{const estimate=temperatureAt(r), parts=detailParts(r);return <Fragment key={r.id}><div className="future-wx-event" data-tone={r.tone} data-quiet={r.quietSummary||undefined} data-board-hazard={r.boardTop||undefined}>
        {forecastStamp(r)}
        {!r.quietSummary&&<span className="future-wx-icon" aria-hidden="true">
          {iconFor(r)}
        </span>}
        <div className="future-wx-copy">
          <strong className="future-wx-event-name" title={r.label==="TSTMS IN THE VICINITY & LIGHT RAIN SHOWERS"?r.label:undefined}>{r.label==="TSTMS IN THE VICINITY & LIGHT RAIN SHOWERS"?"VICINITY TSTMS + LIGHT SHOWERS":forecastLabel(r,r.probability===undefined?r.label:r.label.replace(/^PSBL /,""),true)}</strong>
          {(r.windLabel||parts.length>0)&&<span className="future-wx-detail">
            {r.windLabel&&surfaceWind(r)}
            {r.windLabel&&parts.length>0&&" · "}{parts.map((part,index)=>{
              const metric=r.metrics?.find(m=>m.text===part);
              return <span key={index}>{index>0&&" · "}{metric?metricPart(metric):colorFlightCategory(part)}</span>;
            })}
          </span>}
          {r.shearLabel&&<span className="future-wx-detail future-wx-shear" title="Forecast wind from this direction and at this speed at the stated height above ground">
            {r.label!=="LOW-LEVEL WIND SHEAR"&&<strong>{showWindDetail(r)&&<WindSymbol className="wind-label-symbol" />}WIND SHEAR: </strong>}<span>{r.shearLabel}</span>
          </span>}
        </div>
        {(!r.quietSummary||estimate!==null)&&<strong className="future-wx-est-temperature" title={estimate===null?"Forecast temperature unavailable":"Estimated temperature at the start of this forecast window, or the current hour if already active"}
          aria-label={estimate===null?"Estimated temperature unavailable":`Estimated ${estimate} degrees Fahrenheit`}>
          {estimate===null?"—":<><small>~</small>{estimate}<small>°F</small></>}
        </strong>}
        {r.tempo?.map(t=><div className="future-wx-tempo" key={t.id}>
          {forecastStamp(t)}
          <span className="future-wx-icon" aria-hidden="true">{iconFor(t)}</span>
          <span className="future-wx-detail"><b>{forecastLabel(t,t.label)}</b>{t.windLabel&&<> · {surfaceWind(t)}</>}{t.metrics?.map(m=><Fragment key={m.kind}> · {metricPart(m)}</Fragment>)}</span>
        </div>)}
        {r.chances?.map(chance=><div className="future-wx-tempo future-wx-chance" key={chance.id}>
          {forecastStamp(chance)}
          <span className="future-wx-icon" aria-hidden="true">{iconFor(chance)}</span>
          <span className="future-wx-detail"><b>{forecastLabel(chance,chance.label.replace(/^PSBL /,""))}</b>
            {chance.windLabel&&<> · {surfaceWind(chance)}</>}
            {detailParts(chance).map((part,index)=>{
              const metric=chance.metrics?.find(m=>m.text===part);
              return <Fragment key={index}> · {metric?metricPart(metric):colorFlightCategory(part)}</Fragment>;
            })}</span>
        </div>)}
      </div>
      </Fragment>})}
      {empty&&<div className="forecast-empty">{empty}</div>}
    </div>
  </article>;
}
