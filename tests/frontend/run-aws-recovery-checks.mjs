// Opt-in browser acceptance: disposable H2 only, paired with Huy's pre-approved AWS dev resources.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

if (process.env.QA_AWS_CONFIRMED !== '1') throw Error('Confirm the isolated AWS dev environment first');
const manifest = JSON.parse(fs.readFileSync(process.env.QA_AWS_MANIFEST, 'utf8'));
for (const field of ['table', 'input', 'output', 'function']) {
    if (!manifest[field]?.startsWith('utegear-aws07-dev-')) throw Error('Only the approved disposable dev resource prefix is allowed');
}
const output = path.resolve(process.argv[2]);
fs.mkdirSync(output, { recursive: true });
const cache = process.env.QA_MAVEN_CACHE;
if (!cache || !process.env.QA_RECOVERY_OPERATOR) throw Error('Set Maven cache and the local AWS recovery operator path');
const password = randomUUID() + 'Ab1!', email = 'qa-admin@example.test';
const helper = path.join(output, 'QaHash.java');
fs.writeFileSync(helper, 'import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder; class QaHash { public static void main(String[] a) { System.out.print(new BCryptPasswordEncoder().encode(System.getenv("QA_ADMIN_PASSWORD"))); } }');
const cp = ['org/springframework/security/spring-security-crypto/6.3.10/spring-security-crypto-6.3.10.jar', 'org/springframework/spring-jcl/6.1.21/spring-jcl-6.1.21.jar'].map(p => path.join(cache,p)).join(path.delimiter);
const hash = spawnSync('java',['--class-path',cp,helper],{encoding:'utf8',env:{...process.env,QA_ADMIN_PASSWORD:password}});
if (!hash.stdout?.startsWith('$2')) throw Error('Cannot create disposable admin password hash');
const seed = path.join(output, 'seed.sql');
fs.writeFileSync(seed, fs.readFileSync('tests/frontend/fixtures/admin-media-test.sql','utf8') + `\nINSERT INTO roles(id,name) VALUES(101,'ADMIN');\nINSERT INTO users(id,full_name,email,password_hash,enabled,created_at,updated_at) VALUES(900,'QA Admin','${email}','${hash.stdout.trim()}',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);\nINSERT INTO user_roles(user_id,role_id) VALUES(900,101);\nINSERT INTO users(id,full_name,email,password_hash,enabled,created_at,updated_at) VALUES(901,'QA Customer','qa-customer@example.test','${hash.stdout.trim()}',true,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP);\nINSERT INTO user_roles(user_id,role_id) VALUES(901,100);\n`);
const env = {...process.env, AWS_PROFILE:'utegear-backend-local', AWS_REGION:'ap-southeast-2', AWS_DEFAULT_REGION:'ap-southeast-2',
    UTEGEAR_AWS_IMAGE_UPLOAD_ENABLED:'true', UTEGEAR_AWS_IMAGE_UPLOAD_REGION:'ap-southeast-2',
    UTEGEAR_AWS_IMAGE_UPLOAD_TABLE:manifest.table, UTEGEAR_AWS_IMAGE_UPLOAD_BUCKET:manifest.input, UTEGEAR_AWS_IMAGE_OUTPUT_BUCKET:manifest.output};
// Never inherit durable keys or datasource/application JSON from another environment.
for (const key of ['AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','AWS_SESSION_TOKEN','SPRING_APPLICATION_JSON','DATABASE_URL','DATABASE_PASSWORD','DATABASE_USERNAME']) delete env[key];
const args = `--server.port=18081 --server.address=127.0.0.1 --spring.datasource.url=jdbc:h2:mem:qa_aws;MODE=PostgreSQL;DB_CLOSE_DELAY=-1;DATABASE_TO_LOWER=TRUE --spring.datasource.driver-class-name=org.h2.Driver --spring.datasource.username=sa --spring.datasource.password= --spring.flyway.enabled=false --spring.config.additional-location=file:src/test/resources/application-test.properties --spring.jpa.hibernate.ddl-auto=create-drop --spring.jpa.defer-datasource-initialization=true --spring.sql.init.mode=always --spring.sql.init.data-locations=file:${seed.replaceAll('\\','/')} --app.websocket.allowed-origins=http://127.0.0.1:18081 --jwt.expiration=3600000`;
const command = `& .\\mvnw.cmd -B '-Dmaven.repo.local=${cache}' spring-boot:run '-Dspring-boot.run.useTestClasspath=true' '-Dspring-boot.run.profiles=test' '-Dspring-boot.run.arguments=${args}'`;
const fd = fs.openSync(path.join(output,'server.log'),'w');
let server;
try {
    let occupied=false;
    try { await fetch('http://127.0.0.1:18081/',{signal:AbortSignal.timeout(1000)}); occupied=true; } catch {}
    if (occupied) throw Error('Port 18081 already occupied; existing process left untouched');
    server=spawn('powershell.exe',['-NoProfile','-Command',command],{stdio:['ignore',fd,fd],env,windowsHide:true});
    let ready=false;
    for(let i=0;i<180;i++) {
        if(server.exitCode!=null) throw Error('Local backend exited; inspect private server.log');
        try { const r=await fetch('http://127.0.0.1:18081/api/products/200',{signal:AbortSignal.timeout(1000)}); if(r.ok){ready=true;break;} } catch {}
        await new Promise(resolve=>setTimeout(resolve,500));
    }
    if(!ready) throw Error('Disposable backend startup timed out');
    console.log('H2-only backend ready; starting actual browser + AWS acceptance');
    const suites=process.env.QA_CUSTOMER_ONLY==='1'?['aws-recovery-customer-browser.mjs']:['aws-recovery-browser.mjs','aws-recovery-customer-browser.mjs'];
    for(const suite of suites){
        const child=spawn(process.execPath,['--experimental-websocket','tests/frontend/'+suite,'http://127.0.0.1:18081','http://127.0.0.1:9238',output],{stdio:'inherit',env:{...env,QA_ADMIN_EMAIL:email,QA_ADMIN_PASSWORD:password,QA_CUSTOMER_EMAIL:'qa-customer@example.test',QA_CUSTOMER_PASSWORD:password},windowsHide:true});
        const exit=await new Promise(resolve=>child.on('exit',code=>resolve(code??1)));
        if(exit!==0){process.exitCode=exit;break;}
    }
} finally {
    if(server?.pid && server.exitCode==null) spawnSync('taskkill',['/PID',String(server.pid),'/T','/F'],{stdio:'ignore',windowsHide:true});
    fs.closeSync(fd);
    for(const file of [seed,helper]) if(fs.existsSync(file)) fs.unlinkSync(file);
}
