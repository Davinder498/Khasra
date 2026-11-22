import type { Config } from '@netlify/functions';
import { coverageNotice } from '../../shared/villages';
import { fail, query } from '../lib/http';
import { browseVillages, listDistrictVillages, VILLAGE_BROWSE_PAGE_SIZE } from '../lib/registry';

// First choose a Bhunaksha district. Selecting it immediately lists its villages;
// tehsil is an optional filter, not a required navigation step.
export default async function handler(request: Request) {
  if (request.method !== 'GET') return fail(405, 'Only GET is supported.');
  let district: string | null, tehsil: string | null, page: number;
  try {
    const params = query(request, ['district', 'tehsil', 'page']);
    district = params.get('district');
    tehsil = params.get('tehsil');
    const rawPage=params.get('page');
    if ((district !== null && !/^\d{2}$/.test(district)) ||
        (tehsil !== null && (!district || !/^\d{3}$/.test(tehsil))) ||
        (rawPage !== null && (!district || !/^(0|[1-9]\d{0,2})$/.test(rawPage))) ||
        (rawPage !== null && Number(rawPage) > 100)) throw new Error();
    page=rawPage===null?0:Number(rawPage);
  } catch { return fail(400, 'Use a valid district, optional tehsil and page 0–100.'); }
  try {
    if (!district) {
      const items=await browseVillages(null);
      return Response.json({level:'district',items,villages:[],limit:0,page:0,total:0,
        hasMore:false,coverage:coverageNotice},
      {headers:{'Cache-Control':'public, max-age=30'}});
    }
    const [tehsils,results]=await Promise.all([
      browseVillages(district),listDistrictVillages(district,tehsil,page),
    ]);
    return Response.json({level:'village',items:tehsils,villages:results.villages,
      limit:VILLAGE_BROWSE_PAGE_SIZE,page,total:results.total,
      hasMore:(page+1)*VILLAGE_BROWSE_PAGE_SIZE<results.total,
      coverage:coverageNotice},
    {headers:{'Cache-Control':'public, max-age=30'}});
  } catch { return fail(503, 'Village browsing is temporarily unavailable. Please retry.'); }
}
export const config: Config = {path:'/api/villages/browse',rateLimit:{windowSize:60,windowLimit:90,aggregateBy:['ip','domain']}};
