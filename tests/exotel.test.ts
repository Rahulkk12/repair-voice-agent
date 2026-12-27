import {describe,it,expect,vi} from "vitest";
import {connectExotelFlow} from "../src/exotel.js";
const config={accountSid:"test",apiKey:"test",apiToken:"test",callerId:"08000000000",flowId:"123"};
describe("Exotel flow adapter",()=>{
  it("submits a flow request and returns the call reference",async()=>{
    const request=vi.fn(async()=>new Response(JSON.stringify({Call:{Sid:"call-reference"}}),{status:200}));
    expect(await connectExotelFlow(config,"+919876543210",request as typeof fetch)).toBe("call-reference");
    const body=request.mock.calls[0] as unknown as [string,RequestInit];
    expect(body[0]).toContain("/v1/Accounts/test/Calls/connect");
    expect((body[1].body as URLSearchParams).get("From")).toBe("+919876543210");
  });
  it("rejects invalid numbers without making a request",async()=>{
    const request=vi.fn();
    await expect(connectExotelFlow(config,"invalid",request as typeof fetch)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it("uses the Singapore regional host when configured",async()=>{
    const request=vi.fn(async()=>new Response(JSON.stringify({Call:{Sid:"call-reference"}}),{status:200}));
    await connectExotelFlow({...config,host:"api.exotel.com"},"+919876543210",request as typeof fetch);
    const call=request.mock.calls[0] as unknown as [string,RequestInit];
    expect(call[0]).toBe("https://api.exotel.com/v1/Accounts/test/Calls/connect.json");
  });
  it("defaults to the Mumbai host when no host is configured",async()=>{
    const request=vi.fn(async()=>new Response(JSON.stringify({Call:{Sid:"call-reference"}}),{status:200}));
    await connectExotelFlow(config,"+919876543210",request as typeof fetch);
    const call=request.mock.calls[0] as unknown as [string,RequestInit];
    expect(call[0]).toBe("https://api.in.exotel.com/v1/Accounts/test/Calls/connect.json");
  });
  it("rejects a host outside exotel.com without making a request",async()=>{
    const request=vi.fn();
    await expect(connectExotelFlow({...config,host:"evil.example.com"},"+919876543210",request as typeof fetch)).rejects.toThrow("Invalid Exotel API host");
    expect(request).not.toHaveBeenCalled();
  });
});
