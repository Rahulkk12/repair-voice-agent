import {existsSync} from "node:fs";
import {connectExotelFlow} from "../src/exotel.js";
if(existsSync(".env"))process.loadEnvFile(".env");
const [flag,number]=process.argv.slice(2);
if(flag!=="--dial"||!number)throw new Error("Usage: npm run call -- --dial +COUNTRYCODE_NUMBER");
const {EXOTEL_ACCOUNT_SID,EXOTEL_API_KEY,EXOTEL_API_TOKEN,EXOTEL_CALLER_ID,EXOTEL_FLOW_ID,EXOTEL_HOST}=process.env;
if(!EXOTEL_ACCOUNT_SID||!EXOTEL_API_KEY||!EXOTEL_API_TOKEN||!EXOTEL_CALLER_ID||!EXOTEL_FLOW_ID)
  throw new Error("Exotel account and flow configuration are required");
const sid=await connectExotelFlow({accountSid:EXOTEL_ACCOUNT_SID,apiKey:EXOTEL_API_KEY,
  apiToken:EXOTEL_API_TOKEN,callerId:EXOTEL_CALLER_ID,flowId:EXOTEL_FLOW_ID,
  host:EXOTEL_HOST||undefined},number);
console.log("Call submitted. Reference:",sid);
