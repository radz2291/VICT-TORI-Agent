import {isIP,BlockList} from 'node:net';
import {checkServerIdentity,type PeerCertificate} from 'node:tls';

/** Validation/plan only. Deliberately no DNS/HTTP client, no mutable server registry and no credentials.
 * IPv4 only until reviewed IPv6 policy exists. Owned-loopback proof uses a separate fixed test adapter. */
const prohibited=new BlockList();
for(const [address,bits] of [
  ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],['169.254.0.0',16],['172.16.0.0',12],
  ['192.0.0.0',24],['192.0.2.0',24],['192.31.196.0',24],['192.52.193.0',24],['192.88.99.0',24],['192.168.0.0',16],
  ['192.175.48.0',24],['198.18.0.0',15],['198.51.100.0',24],['203.0.113.0',24],['224.0.0.0',3],
] as const)prohibited.addSubnet(address,bits,'ipv4');
const fail=()=>{throw Error('TORI_MCP_REVIEWED_SOCKET_REFUSED');};
const validIpv4=(ip:unknown):ip is string=>typeof ip==='string'&&isIP(ip)===4&&!prohibited.check(ip,'ipv4');
const digest=(value:unknown):value is string=>typeof value==='string'&&/^sha256:[a-f0-9]{64}$/.test(value);
const literal=(value:unknown):value is string=>typeof value==='string'&&/^[a-z][a-z0-9.-]{0,79}$/.test(value);
const own=(value:unknown,keys:readonly string[]):value is Record<string,unknown>=>!!value&&Object.getPrototypeOf(value)===Object.prototype&&
  Reflect.ownKeys(value).length===keys.length&&keys.every(k=>{const d=Object.getOwnPropertyDescriptor(value,k);return !!d&&'value' in d&&d.enumerable;});

const keys=['namespace','serverName','serverVersion','tool','inputHash','outputHash','authVersion','host','port','path','resolvedAddresses'] as const;
type Reviewed=Readonly<{namespace:string;serverName:string;serverVersion:string;tool:string;inputHash:string;outputHash:string;
  authVersion:string;host:string;port:443;path:string;resolvedAddresses:readonly string[]}>;
type Resolve= (host:string)=>Promise<readonly string[]>;
function addresses(value:unknown):readonly string[]{
  if(!Array.isArray(value)||!value.length||value.length>16)return fail();
  const result:string[]=[];
  for(let index=0;index<value.length;index++){
    const d=Object.getOwnPropertyDescriptor(value,String(index));
    if(!d||!('value' in d)||!validIpv4(d.value)||result.includes(d.value))return fail();
    result.push(d.value);
  }
  return Object.freeze(result.sort());
}
function validate(value:unknown):Reviewed{
  if(!own(value,keys))return fail();
  const {namespace,serverName,serverVersion,tool,inputHash,outputHash,authVersion,host,port,path,resolvedAddresses}=value;
  if(!literal(namespace)||!literal(serverName)||typeof serverVersion!=='string'||!/^\d+\.\d+\.\d+$/.test(serverVersion)||
     !literal(tool)||!digest(inputHash)||!digest(outputHash)||typeof authVersion!=='string'||!/^[a-z][a-z0-9.-]{0,63}@[1-9]\d{0,8}$/.test(authVersion)||
     typeof host!=='string'||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)||host.length>253||
     isIP(host)||/\.(localhost|local|internal|home|lan|onion)$/.test(host)||port!==443||
     typeof path!=='string'||!/^\/[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*$/.test(path))return fail();
  return Object.freeze({namespace,serverName,serverVersion,tool,inputHash,outputHash,authVersion,host,port,path,resolvedAddresses:addresses(resolvedAddresses)});
}
export function openReviewedSocketPlan(registration:unknown,resolve:Resolve){
  const reviewed=validate(registration);
  const exactUrl='https://'+reviewed.host+reviewed.path;
  /** Only for a host transport with TLS hostname verification. Numeric socket destination prevents a second lookup.
   * Resolve exact DNS set before each plan; a single unapproved/mixed/private address refuses rather than being filtered. */
  async function plan(sdkEndpoint:unknown){
    if(sdkEndpoint!==exactUrl)return fail();
    let found:readonly string[];
    try{found=addresses(await resolve(reviewed.host));}catch{return fail();}
    if(found.length!==reviewed.resolvedAddresses.length||found.some((ip,i)=>ip!==reviewed.resolvedAddresses[i]))return fail();
    return Object.freeze({
      hostname:found[0],port:reviewed.port,path:reviewed.path,servername:reviewed.host,
      hostHeader:reviewed.host,agent:false as const,rejectUnauthorized:true as const,
      lookup(_hostname:string,_options:unknown,callback:(error:Error)=>void){callback(Error('TORI_MCP_UNEXPECTED_DNS'));},
      checkServerIdentity(_host:string,cert:PeerCertificate){return checkServerIdentity(reviewed.host,cert);},
    });
  }
  /** Use before receiving/streaming any response. Never follow even same-origin redirects. */
  function checkResponse(status:unknown,location:unknown,setCookie:unknown){
    if(typeof status!=='number'||!Number.isInteger(status)||status<200||status>299||location!==undefined||setCookie!==undefined)return fail();
  }
  return Object.freeze({reviewed,exactUrl,plan,checkResponse});
}
