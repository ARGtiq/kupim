import { ilcheckEndpoint } from "../../src/lib/ilcheck-endpoint";
interface ApiEvent { url: URL; req: Request }
export default async function ilcheckMiddleware(event: ApiEvent, next: () => unknown | Promise<unknown>) {
  if(event.url.pathname === "/api/ilcheck/v1") return ilcheckEndpoint(event.req);
  if(!/^\/(?:l|t)\//.test(event.url.pathname)) return next();
  const result = await next();
  if(!(result instanceof Response)) return result;
  const headers=new Headers(result.headers);
  headers.set("cache-control","private, no-store");
  headers.set("referrer-policy","no-referrer");
  headers.set("x-robots-tag","noindex, nofollow");
  return new Response(result.body,{status:result.status,statusText:result.statusText,headers});
}
