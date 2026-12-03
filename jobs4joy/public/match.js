import {profile} from './profile.js';

const HOUSTON=new RegExp('\\b('+[...new Set(profile.locations)].map(s=>s.toLowerCase().replace(/ /g,'\\s+')).join('|')+')\\b');
export const isHoustonArea=location=>HOUSTON.test(String(location||'').toLowerCase());

// Explainable keyword scoring. Not a hiring probability.
export function match(job,minimum=profile.minimum){
  const title=String(job.title||'').toLowerCase(),body=String(job.description||'').toLowerCase(),all=title+' '+body;
  const reasons=[];let score=25;
  const roles=[/business (operations|process|systems|analyst)/,/data analyst|reporting analyst|business intelligence|\bbi analyst/,/vendor analyst|procurement|supply chain analyst|purchasing/,/implementation|application analyst|sales systems|salesforce/,/operations (analyst|coordinator|specialist)|marketing analyst|workflow|automation|process analyst/];
  if(roles.some(r=>r.test(title))){score+=25;reasons.push('Target career path')}
  if(/\b(junior|jr\.?|entry.level|associate|analyst i|apprentice|coordinator|new grad)\b/.test(title)){score+=12;reasons.push('Early-career title')}
  if(/\b(senior|sr\.?|lead|principal|director|manager|architect|staff)\b/.test(title)){score-=35;reasons.push('Seniority may be a stretch')}
  if(job.remote){score+=6;reasons.push('Remote role')}
  else if(isHoustonArea(job.location)){score+=6;reasons.push('Houston area')}
  const groups=[['Reporting / BI',/dashboard|power bi|tableau|reporting|visualization|looker/],['Data / SQL',/\bsql\b|analytics|data analysis|python/],['Process improvement',/process improvement|workflow|automation|\bsops?\b|standard operating/],['Vendor / procurement',/vendor|procurement|supplier|purchasing/],['Systems / support',/systems|software|implementation|technical support|crm|salesforce/],['Coordination',/stakeholder|cross.functional|project coordination|coordinat/],['Excel / spreadsheets',/excel|spreadsheet|google sheets/]];
  for(const [label,re] of groups)if(re.test(all)){score+=5;reasons.push(label)}
  if(job.max&&job.max<minimum){score-=30;reasons.push('Below salary target')}
  else if(job.min>=minimum&&!job.estimated){score+=8;reasons.push('Salary meets target')}
  else if(!job.max&&!job.min){reasons.push('Salary not disclosed')}
  else if(job.estimated){reasons.push('Salary is estimated')}
  else{reasons.push('Salary range overlaps or needs confirmation')}
  if(/\b(?:[5-9]|1[0-9])\+? years?\b/.test(body)){score-=15;reasons.push('Check experience requirement')}
  return {...job,score:Math.max(0,Math.min(99,score)),reasons};
}

const norm=s=>String(s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function rank(jobs,minimum=profile.minimum){
  const seen=new Set();
  return jobs.filter(j=>{
    const k=norm(j.title)+'|'+norm(j.company)+'|'+(j.remote?'remote':norm(j.location));
    if(seen.has(k))return false;seen.add(k);
    return !j.max||j.max>=minimum||j.estimated;
  }).map(j=>match(j,minimum)).sort((a,b)=>b.score-a.score||String(b.date).localeCompare(String(a.date)));
}
