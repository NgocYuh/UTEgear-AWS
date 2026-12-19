// Real Chromium + local Spring Boot + disposable AWS. No API interception or production DB.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createBrowser as openBrowser } from './browser-harness.mjs';
const createBrowser = options => openBrowser({...options,isolate:true});

const [base,cdp,dir]=process.argv.slice(2), output=path.resolve(dir);
for(const url of [base,cdp]) assert.equal(new URL(url).hostname,'127.0.0.1');
assert.equal(process.env.QA_AWS_CONFIRMED,'1');
const operator=path.resolve(process.env.QA_RECOVERY_OPERATOR), manifest=path.resolve(process.env.QA_AWS_MANIFEST);
const privateDir=path.dirname(manifest), browsers=[],checks=[];
const check=(value,name)=>{assert.ok(value,name);checks.push({name,status:'PASS'});console.log('PASS:',name);};
const control=(phase,...args)=>{
    const result=spawnSync('python',[operator,phase,...args],{cwd:path.dirname(path.dirname(operator)),encoding:'utf8',env:process.env,windowsHide:true,timeout:90000});
    if(result.status!==0) throw Error(`AWS dev operator failed at ${phase}; inspect private log`);
    fs.appendFileSync(path.join(output,'operator.log'),result.stdout+'\n'+(result.stderr||''));
};
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const screenshot=async(browser,name)=>{const r=await browser.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(path.join(output,name+'.png'),Buffer.from(r.data,'base64'));};
const uploadCount=b=>b.requests.filter(r=>r.method==='POST'&&r.route==='/api/admin/products/200/aws-image-jobs').length;
const upload=async(b,name)=>{
    const dom=await b.send('DOM.getDocument');const el=await b.send('DOM.querySelector',{nodeId:dom.root.nodeId,selector:'[data-aws-file-input]'});
    await b.send('DOM.setFileInputFiles',{nodeId:el.nodeId,files:[path.resolve('img01/samples/'+name)]});
    await b.evaluate(`document.querySelector('[data-aws-upload-form]').requestSubmit()`);
};
let admin;
try {
    check((await(await fetch(base+'/api/products/200')).json()).slug==='qa-multi-200','H2 disposable product marker');
    admin=await createBrowser({base,cdp,browsers});
    // Real regional AWS requests and first JVM/client initialization can exceed the shared UI harness's 10s window.
    admin.wait=async expression=>{
        const end=Date.now()+45000;
        while(Date.now()<end){if(await admin.evaluate(expression).catch(()=>false))return;await delay(150);}
        throw Error('AWS browser state timeout: '+expression.slice(0,120));
    };
    await admin.login(process.env.QA_ADMIN_EMAIL,process.env.QA_ADMIN_PASSWORD);
    await admin.navigate('/admin/products#product-media','/admin/products');await admin.wait(`!document.querySelector('[data-media-controls]').disabled`);
    await admin.fill('[data-media-search]',{q:'QA Multi'});await admin.wait(`!!document.querySelector('[data-media-product] option[value="200"]')&&!document.querySelector('[data-media-controls]').disabled`);
    await admin.evaluate(`document.querySelector('[data-media-product]').value='200';document.querySelector('[data-media-product]').dispatchEvent(new Event('change'))`);
    await admin.wait(`!document.querySelector('[data-aws-image-jobs]').hidden`);
    check(await admin.evaluate(`document.querySelector('[data-aws-image-jobs]').dataset.awsMode==='live'`),'Production frontend uses live API transport');
    const legacy=await fetch(base+'/api/products/200').then(r=>r.json());
    check(!legacy.awsPrimaryImage,'Product initially uses legacy image fallback');
    const validationPosts=uploadCount(admin);
    for(const [type,size,message] of [['image/png',4194305,'4 MiB'],['image/gif',20,'JPEG']]){
        await admin.evaluate(`(()=>{const dt=new DataTransfer();dt.items.add(new File([new Uint8Array(${size})],'invalid.img',{type:${JSON.stringify(type)}}));document.querySelector('[data-aws-file-input]').files=dt.files;document.querySelector('[data-aws-upload-form]').requestSubmit();})()`);
        await admin.wait(`document.querySelector('[data-aws-status]').textContent.includes(${JSON.stringify(message)})`);
    }
    check(uploadCount(admin)===validationPosts,'Oversized and unsupported input blocked before HTTP upload');
    await upload(admin,'landscape.jpg');
    await admin.wait(`UTEGear.AwsImageJobs.lastController.state.job?.status==='READY'&&!document.querySelector('[data-aws-preview-grid]').hidden`);
    const first=await admin.evaluate(`({jobId:UTEGear.AwsImageJobs.lastController.state.jobId,version:UTEGear.AwsImageJobs.lastController.state.job.imageVersion})`);
    check(await admin.evaluate(`document.querySelector('[data-aws-preview-thumbnail]').naturalWidth===320&&document.querySelector('[data-aws-preview-detail]').naturalWidth===640`),'Real S3/Lambda READY previews render in browser');
    await admin.evaluate(`document.querySelector('[data-aws-apply]').click()`);await admin.wait(`UTEGear.AwsImageJobs.lastController.state.job?.isApplied&&!UTEGear.AwsImageJobs.lastController.state.busy`);
    const applied=await fetch(base+'/api/products/200').then(r=>r.json());check(applied.awsPrimaryImage.jobId===first.jobId,'Apply persists to disposable H2 and public API');
    await screenshot(admin,'01-valid-ready-applied');
    const publicBrowser=await createBrowser({base,cdp,browsers});
    await publicBrowser.navigate('/products/200');await publicBrowser.wait(`document.querySelector('#mainProductImage').complete&&document.querySelector('#mainProductImage').naturalWidth>0`);
    check(await publicBrowser.evaluate(`new URL(document.querySelector('#mainProductImage').src).pathname.endsWith('/detail')&&document.querySelector('#mainProductImage').naturalWidth===640`),'Storefront displays the real detail image');
    await publicBrowser.navigate('/products?q=QA%20Multi');
    check(await publicBrowser.evaluate(`!!Array.from(document.querySelectorAll('.product-card img')).find(img=>new URL(img.src).pathname.endsWith('/thumbnail'))`),'Catalog uses AWS thumbnail route');
    await publicBrowser.navigate('/products/100');check(await publicBrowser.evaluate(`!document.querySelector('#mainProductImage').src.includes('/aws-images/')`),'Legacy product keeps its fallback image');
    await upload(admin,'broken.jpg');await admin.wait(`UTEGear.AwsImageJobs.lastController.state.job?.error?.code==='INVALID_IMAGE'`);
    const brokenId=await admin.evaluate('UTEGear.AwsImageJobs.lastController.state.jobId');
    check(await admin.evaluate(`document.querySelector('[data-aws-error-box]').textContent.includes('INVALID_IMAGE')&&document.querySelector('[data-aws-apply]').hidden&&document.querySelector('[data-aws-preview-grid]').hidden`),'Corrupt image shows FAILED reason and hides Apply/preview');
    check((await fetch(base+'/api/products/200').then(r=>r.json())).awsPrimaryImage.jobId===first.jobId,'Corrupt upload preserves previously applied image');
    check((await fetch(base+`/api/products/200/aws-images/${brokenId}/detail`)).status===404,'Unapplied job image remains private');
    check([401,403].includes((await fetch(base+`/api/admin/products/200/aws-image-jobs/${brokenId}`)).status),'Guest cannot read admin job status');
    await screenshot(admin,'02-invalid-image');
    control('runtime-mode');await delay(1500);
    await upload(admin,'landscape.jpg');await admin.wait(`UTEGear.AwsImageJobs.lastController.state.job?.error?.code==='PROCESSING_FAILED'`);
    const recoveryId=await admin.evaluate('UTEGear.AwsImageJobs.lastController.state.jobId');control('track',recoveryId);
    check(await admin.evaluate(`document.querySelector('[data-aws-error-box]').textContent.includes('Kiểm tra lại')&&document.querySelector('[data-aws-apply]').hidden`),'Execution failure offers recheck after operator recovery');
    await screenshot(admin,'03-execution-failed');
    const posts=uploadCount(admin);
    for(let i=0;i<10&&!fs.existsSync(path.join(privateDir,'failure-record.json'));i++){
        control('poll');if(!fs.existsSync(path.join(privateDir,'failure-record.json'))) await delay(10000);
    }
    assert.ok(fs.existsSync(path.join(privateDir,'failure-record.json')),'Actual failure record must arrive in SQS');
    console.log('SQS error captured; waiting until all old dev async work has expired');
    const state=JSON.parse(fs.readFileSync(manifest,'utf8'));
    while(Date.now()/1000-state.invokedAt<=132) await delay(1000);
    control('recover');await delay(1500);control('reopen-ui');
    await admin.evaluate(`document.querySelector('[data-aws-recheck]').click()`);await admin.wait(`UTEGear.AwsImageJobs.lastController.state.job?.status==='PENDING'&&!UTEGear.AwsImageJobs.lastController.state.busy`);
    check(await admin.evaluate(`document.querySelector('[data-aws-error-box]').hidden&&document.querySelector('[data-aws-preview-grid]').hidden&&document.querySelector('[data-aws-apply]').hidden`),'Reopened PENDING clears old error and keeps Apply/preview hidden');
    await screenshot(admin,'04-same-job-reopened');
    control('invoke-recovered');
    for(let i=0;i<15;i++){
        await admin.evaluate(`document.querySelector('[data-aws-recheck]').click()`);await admin.wait(`!UTEGear.AwsImageJobs.lastController.state.busy`);
        if(await admin.evaluate(`UTEGear.AwsImageJobs.lastController.state.job?.status==='READY'`))break;
        await delay(1000);
    }
    check(await admin.evaluate(`UTEGear.AwsImageJobs.lastController.state.jobId===${JSON.stringify(recoveryId)}&&UTEGear.AwsImageJobs.lastController.state.job.status==='READY'&&!document.querySelector('[data-aws-preview-grid]').hidden&&document.querySelector('[data-aws-error-box]').hidden`),'Manual Recheck displays READY previews for the same recovered job');
    check(uploadCount(admin)===posts,'Recovery recheck never creates a new upload');
    check((await fetch(base+'/api/products/200').then(r=>r.json())).awsPrimaryImage.jobId===first.jobId,'Recovered result does not apply itself');
    await screenshot(admin,'05-same-job-recovered-ready');
    await admin.evaluate(`document.querySelector('[data-aws-apply]').click()`);await admin.wait(`UTEGear.AwsImageJobs.lastController.state.job?.isApplied&&!UTEGear.AwsImageJobs.lastController.state.busy`);
    const version=await admin.evaluate('UTEGear.AwsImageJobs.lastController.state.job.imageVersion');
    await admin.evaluate(`document.querySelector('[data-aws-apply]').click()`);await admin.wait(`!UTEGear.AwsImageJobs.lastController.state.busy`);
    check(await admin.evaluate(`UTEGear.AwsImageJobs.lastController.state.job.imageVersion===${version}`),'Repeated Apply preserves image version');
    check((await fetch(base+'/api/products/200').then(r=>r.json())).awsPrimaryImage.jobId===recoveryId,'Recovered image applies through the real backend');
    for(const width of [1440,768,390]){
        await admin.send('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width===390});
        check(await admin.evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'Admin recovery panel fits '+width+'px');
        await screenshot(admin,'06-recovered-'+width);
    }
    const guest=await createBrowser({base,cdp,browsers});await guest.navigate('/admin/products','/login');
    check(await guest.evaluate(`document.querySelector('[data-aws-image-jobs]')===null`),'Guest cannot open the admin panel');
    await admin.evaluate('UTEGear.Auth.logout()');check(await admin.evaluate(`document.querySelector('[data-aws-image-jobs]').hidden`),'Logout clears recovered job and previews');
    check(browsers.every(b=>b.errors.length===0),'No uncaught browser exceptions');
    control('verify');
} catch(error) {
    checks.push({name:'Browser acceptance',status:'FAIL',detail:error.message});
    if(admin) {
        await screenshot(admin,'failure').catch(()=>{});
        const snapshot=await admin.evaluate(`({job:UTEGear.AwsImageJobs?.lastController?.state.job,status:document.querySelector('[data-aws-status]')?.textContent,error:document.querySelector('[data-aws-error-box]')?.textContent})`).catch(()=>({}));
        fs.writeFileSync(path.join(output,'failure-state.private.json'),JSON.stringify(snapshot,null,2));
    }
    console.error(error.message);process.exitCode=1;
} finally {
    for(const browser of browsers)await browser.close();
    fs.writeFileSync(path.join(output,'browser-report.json'),JSON.stringify({status:checks.some(c=>c.status==='FAIL')?'FAIL':'PASS',checks,environment:'Local actual Spring Boot/BE-06 + disposable H2 + real S3/Lambda/DynamoDB/SQS',apiInterception:false,productionDataChanged:false},null,2));
}
