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
