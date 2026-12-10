/** Render only an exact one-use local Tori workspace link. Never accept a user target. */
export function renderPlanReadyPage(bootstrapUrl:string):string {
  if(!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}\/bootstrap\/[A-Za-z0-9_-]{43}$/.test(bootstrapUrl)) {
    throw new Error('TORI_PLAN_RETURN_UNAVAILABLE');
  }
  return '<!doctype html><html lang="en"><meta charset="utf-8"><title>Tori connected</title>' +
    '<main><h1>ChatGPT plan connected</h1><p>Continue to the local workspace to run the test.</p>' +
    '<a href="' + bootstrapUrl + '" rel="noreferrer">Open Tori</a></main></html>';
}
