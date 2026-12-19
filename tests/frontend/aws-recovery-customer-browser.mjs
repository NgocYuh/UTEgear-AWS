// Optional companion check while the disposable H2 server is running; never use on Render.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createBrowser} from './browser-harness.mjs';
const [base,cdp,output]=process.argv.slice(2);
assert.equal(new URL(base).hostname,'127.0.0.1');
assert.equal(new URL(cdp).hostname,'127.0.0.1');
assert.equal((await fetch(base+'/api/products/200').then(r=>r.json())).slug,'qa-multi-200');
const browsers=[],checks=[];
try {
    assert.ok(process.env.QA_CUSTOMER_EMAIL&&process.env.QA_CUSTOMER_PASSWORD,'Use the disposable seeded CUSTOMER account from the launcher');
    const customer=await createBrowser({base,cdp,browsers,isolate:true});
    await customer.login(process.env.QA_CUSTOMER_EMAIL,process.env.QA_CUSTOMER_PASSWORD);await customer.navigate('/admin/products','/');
    const denied=await customer.evaluate(`UTEGear.API.get('/api/admin/products/200/aws-image-jobs/9131bc13-5cc1-4914-b581-3ddd50b8a504').then(()=>0,error=>error.status)`);
    assert.equal(denied,403);assert.ok(await customer.evaluate(`!!UTEGear.Session.get()`));
    checks.push({name:'Customer receives 403 for admin job status and keeps session',status:'PASS'});
    assert.equal(browsers[0].errors.length,0);
}catch(error){checks.push({name:'Customer permission browser check',status:'FAIL',detail:error.message});process.exitCode=1;}
finally{
    for(const b of browsers)await b.close();
    fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,'customer-report.json'),JSON.stringify({checks},null,2));console.log(JSON.stringify(checks));
}
