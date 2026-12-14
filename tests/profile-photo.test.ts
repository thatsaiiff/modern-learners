import { beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
const {session, put, get}=vi.hoisted(()=>({session:vi.fn(),put:vi.fn(),get:vi.fn()}));
vi.mock("@/lib/auth/session",()=>({getStudentSession:session}));
vi.mock("@vercel/blob",()=>({get,put,BlobNotFoundError:class extends Error{}}));
import {GET,PUT} from "@/app/api/student/profile/photo/route";

describe("student profile photo",()=>{
  beforeEach(()=>{vi.resetAllMocks();session.mockResolvedValue({studentId:"fixture"});});
  it("requires sign-in",async()=>{session.mockResolvedValue(null);expect((await GET()).status).toBe(401);});
  it("rejects an invalid image",async()=>{expect((await PUT(new Request("http://local",{method:"PUT",body:"text"}))).status).toBe(400);expect(put).not.toHaveBeenCalled();});
  it("normalizes a photo and replaces the current student's private avatar",async()=>{
    const png=await sharp({create:{width:100,height:80,channels:3,background:"red"}}).png().toBuffer();
    const result=await PUT(new Request("http://local",{method:"PUT",body:new Uint8Array(png)}));
    expect(result.status).toBe(204);
    const [path,data,opts]=put.mock.calls[0];expect(path).toBe("student-profiles/fixture/avatar.webp");
    expect(opts.access).toBe("private");expect(await sharp(data).metadata()).toMatchObject({width:320,height:320,format:"webp"});
  });
});
