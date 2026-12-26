// Connects a requested telephone number to an existing Exotel App Bazaar flow.
// The flow and its voice bot must be provisioned in the Exotel account.
export type ExotelConfig={
  accountSid:string;apiKey:string;apiToken:string;callerId:string;flowId:string;
};
export async function connectExotelFlow(
  config:ExotelConfig,number:string,request:typeof fetch=fetch
):Promise<string>{
  if(!/^\+[1-9]\d{7,14}$/.test(number))throw new Error("Use an international telephone number");
  if(!/^[a-zA-Z0-9_-]+$/.test(config.accountSid)||!/^\d+$/.test(config.flowId))
    throw new Error("Invalid Exotel flow configuration");
  const body=new URLSearchParams({
    From:number,CallerId:config.callerId,
    Url:`http://my.exotel.com/${config.accountSid}/exoml/start_voice/${config.flowId}`,
    CallType:"trans"
  });
  const response=await request(`https://api.in.exotel.com/v1/Accounts/${config.accountSid}/Calls/connect.json`,{
    method:"POST",
    headers:{Authorization:"Basic "+Buffer.from(config.apiKey+":"+config.apiToken).toString("base64")},
    body,signal:AbortSignal.timeout(15000)
  });
  if(!response.ok)throw new Error("Exotel could not connect the call (HTTP "+response.status+")");
  const result=await response.json() as {Call?:{Sid?:string}};
  if(!result.Call?.Sid)throw new Error("Exotel did not return a call identifier");
  return result.Call.Sid;
}
