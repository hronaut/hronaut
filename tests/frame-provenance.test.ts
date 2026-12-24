import { describe, expect, it } from 'vitest'
import { FrameProvenance, committedHttpOrigin, type ObservedFrame } from '../src/main/browser/frame-observation/frame-provenance.js'
const parent = { id: 'parent', loaderId: 'p1', url: 'http://example.test/parent' }
const child = { id: 'child', loaderId: 'c1', parentId: 'parent', url: 'http://example.test/child' }
function commit(p: FrameProvenance, frame: ObservedFrame, status = 200) {
  p.observe('Network.requestWillBeSent', { type:'Document',frameId:frame.id,loaderId:frame.loaderId,requestId:frame.loaderId,request:{url:frame.url} })
  p.observe('Network.responseReceived', {type:'Document',frameId:frame.id,loaderId:frame.loaderId,requestId:frame.loaderId,response:{url:frame.url,status}})
  p.observe('Page.frameNavigated', {frame})
}
describe('frame provenance', () => {
  it('reads documents that loaded before the session joined, and holds seen ones to what was seen', () => {
    const p = new FrameProvenance('session')
    expect(p.pair(parent,child)).toBe(true)
    // A request that was on its way when the session joined shows only its response.
    p.observe('Network.responseReceived', {type:'Document',frameId:child.id,loaderId:child.loaderId,requestId:'early',response:{url:child.url,status:200}})
    expect(p.pair(parent,child)).toBe(true)
    p.observe('Network.requestWillBeSent', { type:'Document',frameId:child.id,loaderId:'next',requestId:'next',request:{url:child.url} })
    expect(p.pair(parent,child)).toBe(false)
    expect(p.pair(parent,{...child,loaderId:'next'})).toBe(false)
  })
  it('requires the exact owner and canonical origin', () => {
    const p = new FrameProvenance('session')
    commit(p,child); commit(p,parent); expect(p.pair(parent,child)).toBe(true)
    const foreign = {...child,loaderId:'foreign',url:'http://example.test:8080/child'}
    commit(p,foreign); expect(p.pair(parent,foreign)).toBe(false)
    expect(committedHttpOrigin('HTTP://EXAMPLE.TEST:80/a')).toBe('http://example.test')
    expect(committedHttpOrigin('data:text/html,x')).toBeUndefined()
  })
  it('never revives a poisoned loader through duplicates or same-document events', () => {
    const p = new FrameProvenance('session');commit(p,parent);commit(p,child)
    p.observe('Page.documentOpened',{frame:child});commit(p,child)
    p.observe('Page.navigatedWithinDocument',{frameId:child.id,url:child.url})
    expect(p.pair(parent,child)).toBe(false)
    const fresh={...child,loaderId:'new'};commit(p,fresh);expect(p.pair(parent,fresh)).toBe(true)
    commit(p,child);expect(p.pair(parent,fresh)).toBe(true)
    p.observe('Page.documentOpened',{frame:parent});expect(p.pair(parent,fresh)).toBe(false)
  })
  it.each([200,404,500])('accepts correlated HTTP %i documents', status => {
    const p=new FrameProvenance('s');commit(p,parent);commit(p,child,status);expect(p.pair(parent,child)).toBe(true)
  })
  it.each([204,205,302])('rejects non-final/non-document HTTP %i',status=>{
    const p=new FrameProvenance('s');commit(p,parent);commit(p,child,status);expect(p.pair(parent,child)).toBe(false)
  })
  it.each(['missing','failure'])('keeps a document refused after %s',reason=>{
    const p=new FrameProvenance('s');commit(p,parent);commit(p,child)
    if(reason==='missing')p.observe('Page.documentOpened',{frame:{id:child.id}})
    if(reason==='failure')p.observe('Network.loadingFailed',{requestId:child.loaderId})
    commit(p,child);expect(p.pair(parent,child)).toBe(false)
    p.invalidate();expect(p.pair(parent,child)).toBe(false)
  })
  it.each(['swap','bfcache','session','overflow'])('ends the running observation and reads the page again after %s',reason=>{
    const p=new FrameProvenance('s');commit(p,parent);commit(p,child)
    const before=p.revision
    // A frame of another site moves to its own process, as an ad or a video does.
    if(reason==='swap')p.observe('Page.frameDetached',{frameId:'ad',reason:'swap'})
    if(reason==='bfcache')p.observe('Page.frameNavigated',{frame:parent,type:'BackForwardCacheRestore'})
    if(reason==='session')p.observe('Page.frameNavigated',{frame:child},'foreign')
    if(reason==='overflow')for(let n=0;n<200;n++)commit(p,{...child,id:'ad',loaderId:'overflow'+n})
    expect(p.revision).toBeGreaterThan(before)
    expect(p.pair(parent,child)).toBe(true)
  })
  it('keeps its history through the sessions of workers and out-of-process frames', () => {
    const p=new FrameProvenance('s');commit(p,parent);commit(p,child)
    const before=p.revision
    for(const type of ['worker','iframe']){
      p.observe('Target.attachedToTarget',{sessionId:type,targetInfo:{type,targetId:type}})
      p.observe('Page.frameNavigated',{frame:{...child,url:'http://other.test/'}},type)
    }
    expect(p.revision).toBe(before)
    expect(p.pair(parent,child)).toBe(true)
  })
})
