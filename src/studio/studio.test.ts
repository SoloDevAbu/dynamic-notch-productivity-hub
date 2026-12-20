import {it,expect} from "vitest";
import {validFlow,templates,step,type Step} from "./model";
import {sequence} from "./runner";
it("bounds typed pipelines and stops on failure",async()=>{
 for(const v of templates)expect(validFlow(v)).toBe(true);
 const f=templates[0];
 for(const steps of [[],[step("shelf")],[step("resize"),step("audio")],Array(13).fill(step("note")),[{op:"shell",value:"open"}],[step("quiet"),step("zip")],[{op:"video",value:"../../out"}]]){
 expect(validFlow({...f,steps:steps as Step[]})).toBe(false)
 }
 const log:string[]=[];
 await expect(sequence(f,async(s,i)=>{log.push(s.op);if(i===1)throw Error("stop")})).rejects.toThrow("stop");
 expect(log).toEqual(["resize","convert"]);
});
import {extensions,validatePackage,install} from "./packages";
import clock from "../../examples/widgets/clock.json";
it("quarantines broken packages and requires explicit permission",()=>{
 const m=validatePackage(clock);
 for(const bad of [{schema:0},{hub:3},{permission:"files"},{script:"x"},{items:["../x"]},{items:["https://host"]},{id:"../x"},{kind:"__proto__"}])expect(()=>validatePackage({...m,...bad})).toThrow();
 const rows=install([],m);
 expect(()=>install(rows,m)).toThrow();
 expect(extensions(JSON.stringify({addons:rows})).size).toBe(0);
 expect(extensions(JSON.stringify({addons:[{enabled:true,manifest:m},{}]})).size).toBe(1)
});
