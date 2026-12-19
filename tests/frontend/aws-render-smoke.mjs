// Optional read-only Render smoke; never logs in, uploads, applies, or changes product data.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createBrowser} from './browser-harness.mjs';
const [base,cdp,outputArg]=process.argv.slice(2),output=path.resolve(outputArg);
assert.equal(new URL(base).hostname,'utegear-aws.onrender.com');
assert.equal(new URL(cdp).hostname,'127.0.0.1');
fs.mkdirSync(output,{recursive:true});const checks=[],browsers=[];
const check=(pass,name)=>{assert.ok(pass,name);checks.push({name,status:'PASS'});};
try {
    const r=await fetch(base+'/api/products/219',{signal:AbortSignal.timeout(90000)});check(r.status===200,'Render public product API 200');const p=await r.json();
    check(Boolean(p.awsPrimaryImage?.detailUrl&&p.awsPrimaryImage?.thumbnailUrl),'Applied AWS image reference exists on Render');
    for(const variant of ['thumbnail','detail']){
        const url=new URL(p.awsPrimaryImage[variant+'Url'],base);assert.equal(url.origin,base);
        const image=await fetch(url,{signal:AbortSignal.timeout(30000)});check(image.status===200&&image.headers.get('content-type')?.startsWith('image/'),'Render AWS '+variant+' returns an image');
    }
    const b=await createBrowser({base,cdp,browsers});await b.navigate('/products/219');
    await b.wait(`document.querySelector('#mainProductImage').complete&&document.querySelector('#mainProductImage').naturalWidth>0`);
    check(await b.evaluate(`new URL(document.querySelector('#mainProductImage').src).pathname.includes('/aws-images/')`),'Render detail renders AWS image in browser');
    fs.writeFileSync(path.join(output,'render-applied-detail.png'),Buffer.from((await b.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})).data,'base64'));
    const page=await fetch(base+'/api/products?size=50',{signal:AbortSignal.timeout(30000)}).then(r=>r.json());
    const legacy=(page.content||page.items||[]).find(item=>!item.awsPrimaryImage&&item.primaryImage?.secureUrl?.includes('res.cloudinary.com'));
    if(legacy){
        await b.navigate('/products/'+legacy.id);await b.wait(`document.querySelector('#mainProductImage').complete&&document.querySelector('#mainProductImage').naturalWidth>0`);
        check(await b.evaluate(`new URL(document.querySelector('#mainProductImage').src).hostname==='res.cloudinary.com'`),'Render legacy Cloudinary image still renders');
        fs.writeFileSync(path.join(output,'render-legacy-cloudinary.png'),Buffer.from((await b.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true})).data,'base64'));
    }else checks.push({name:'Render legacy Cloudinary browser sample',status:'NOT_TESTED',detail:'No suitable legacy item in first 50 results'});
    check(b.errors.length===0,'No browser exceptions during Render smoke');
}catch(error){checks.push({name:'Render read-only smoke',status:'FAIL',detail:error.message});process.exitCode=1;}
finally{
    for(const b of browsers)await b.close();
    fs.writeFileSync(path.join(output,'render-report.json'),JSON.stringify({status:checks.some(c=>c.status==='FAIL')?'FAIL':'PASS',checks,readOnly:true,adminMutationTested:false},null,2));
    console.log(JSON.stringify(checks));
}
