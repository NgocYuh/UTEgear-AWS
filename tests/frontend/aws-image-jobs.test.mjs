import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';

const contractRaw = fs.readFileSync(new URL('../../docs/api/mock/aws-image-jobs.json', import.meta.url), 'utf8');
const servedRaw = fs.readFileSync(new URL('../../src/main/resources/static/js/mock/aws-image-jobs.json', import.meta.url), 'utf8');
const templateHtml = fs.readFileSync(new URL('../../src/main/resources/templates/admin/products/list.html', import.meta.url), 'utf8');
const scriptCode = fs.readFileSync(new URL('../../src/main/resources/static/js/domain/aws-image-jobs.js', import.meta.url), 'utf8');
const contract = JSON.parse(contractRaw);
const recovery = JSON.parse(fs.readFileSync(new URL('../../docs/api/mock/aws-image-recovery.json', import.meta.url), 'utf8'));

test('FE-06 rechecks the same failed job through recovery without uploading or applying automatically', async () => {
    let stage = 'timeout';
    let uploads = 0;
    let applies = 0;
    const seenJobs = [];
    const original = { jobId: 'old-applied', imageVersion: 3 };
    const transport = {
        mode: 'live',
        async upload() { uploads++; return structuredClone(recovery.api.stalled.body); },
        async getJob(productId, jobId) {
            seenJobs.push(jobId);
            return structuredClone(recovery.api[stage].body);
        },
        async fetchPreviewBlob() { return new Blob(['preview'], { type: 'image/jpeg' }); },
        async apply() { applies++; throw Error('Recovery must not apply automatically'); }
    };
    const h = createHarness({ transport });
    h.controller.setProduct({ id: 102, status: 'ACTIVE', awsPrimaryImage: original });
    h.submitFile({ name: 'valid.jpg', type: 'image/jpeg', size: 100 });
    await h.waitFor(() => h.controller.state.job?.status === 'FAILED');
    const id = h.controller.state.jobId;
    assert.match(h.elements['[data-aws-error-box]'].textContent, /PROCESSING_TIMEOUT.*Kiểm tra lại/);
    assert.equal(h.elements['[data-aws-apply]'].hidden, true);
    for (stage of ['reopened', 'retry', 'recovered']) {
        h.click('[data-aws-recheck]');
        await h.waitFor(() => !h.controller.state.busy && h.controller.state.job?.status === recovery.api[stage].body.status);
        assert.equal(h.controller.state.jobId, id);
        assert.equal(h.elements['[data-aws-error-box]'].hidden, true);
        if (stage !== 'recovered') assert.equal(h.elements['[data-aws-preview-grid]'].hidden, true);
    }
    assert.equal(h.elements['[data-aws-preview-grid]'].hidden, false);
    assert.equal(h.elements['[data-aws-apply]'].disabled, false);
    assert.equal(h.controller.state.applied.jobId, original.jobId);
    assert.equal(uploads, 1);
    assert.equal(applies, 0);
    assert.ok(seenJobs.every(jobId => jobId === id));
    h.logout();
});

test('FE-06 removes previous attempt previews when a READY job is reopened', async () => {
    let stage = 'recovered';
    const transport = {
        mode: 'live',
        async upload() { return structuredClone(recovery.api.stalled.body); },
        async getJob() { return structuredClone(recovery.api[stage].body); },
        async fetchPreviewBlob() { return new Blob(['preview'], { type: 'image/jpeg' }); }
    };
    const h = createHarness({ transport });
    h.controller.setProduct({ id: 102, status: 'ACTIVE' });
    h.submitFile({ name: 'valid.jpg', type: 'image/jpeg', size: 100 });
    await h.waitFor(() => !h.elements['[data-aws-preview-grid]'].hidden);
    stage = 'reopened';
    h.click('[data-aws-recheck]');
    await h.waitFor(() => !h.controller.state.busy && h.controller.state.job?.status === 'PENDING');
    assert.equal(h.elements['[data-aws-preview-grid]'].hidden, true);
    assert.equal(h.elements['[data-aws-preview-thumbnail]'].src, '');
    assert.equal(h.elements['[data-aws-preview-detail]'].src, '');
    assert.equal(h.elements['[data-aws-apply]'].hidden, true);
    assert.equal(h.revokedUrls.length, 2);
    h.logout();
});

function makeElement(tag = 'div') {
    const listeners = new Map();
    const attrs = new Map();
    const classes = new Set();
    return {
        tagName: tag.toUpperCase(),
        hidden: false,
        disabled: false,
        textContent: '',
        value: '',
        src: '',
        files: [],
        options: [],
        dataset: {},
        className: '',
        classList: {
            toggle(name, force) {
                const add = force === undefined ? !classes.has(name) : Boolean(force);
                if (add) classes.add(name); else classes.delete(name);
                return add;
            },
            contains(name) { return classes.has(name); }
        },
        add(opt) { this.options.push(opt); if (this.options.length === 1) this.value = opt.value; },
        reset() { this.files = []; },
        setAttribute(k, v) { attrs.set(k, String(v)); },
        getAttribute(k) { return attrs.get(k) ?? null; },
        removeAttribute(k) { attrs.delete(k); if (k === 'src') this.src = ''; },
        addEventListener(type, fn) {
            if (!listeners.has(type)) listeners.set(type, []);
            listeners.get(type).push(fn);
        },
        dispatchEvent(event) {
            for (const fn of (listeners.get(event.type) || [])) fn(event);
        }
    };
}

function createHarness(options = {}) {
    const revokedUrls = [];
    let blobSeq = 0;
    const windowListeners = new Map();
    const elements = {
        '[data-aws-image-jobs]': makeElement('section'),
        '[data-aws-upload-form]': makeElement('form'),
        '[data-aws-file-input]': makeElement('input'),
        '[data-aws-mock-scenario]': makeElement('select'),
        '[data-aws-mock-controls]': makeElement('div'),
        '[data-aws-mode-badge]': makeElement('span'),
        '[data-aws-upload-submit]': makeElement('button'),
        '[data-aws-retry-upload]': makeElement('button'),
        '[data-aws-recheck]': makeElement('button'),
        '[data-aws-inspect-applied]': makeElement('button'),
        '[data-aws-apply]': makeElement('button'),
        '[data-aws-new-upload]': makeElement('button'),
        '[data-aws-status]': makeElement('p'),
        '[data-aws-current-applied]': makeElement('p'),
        '[data-aws-job-summary]': makeElement('div'),
        '[data-aws-job-id]': makeElement('code'),
        '[data-aws-job-badge]': makeElement('span'),
        '[data-aws-image-version]': makeElement('strong'),
        '[data-aws-error-box]': makeElement('p'),
        '[data-aws-preview-grid]': makeElement('div'),
        '[data-aws-preview-thumbnail]': makeElement('img'),
        '[data-aws-meta-thumbnail]': makeElement('p'),
        '[data-aws-preview-detail]': makeElement('img'),
        '[data-aws-meta-detail]': makeElement('p')
    };

    const panel = elements['[data-aws-image-jobs]'];
    panel.hidden = true;
    panel.dataset.awsMode = options.mode || 'mock';
    panel.querySelector = selector => elements[selector] || null;

    const root = makeElement('details');
    root.querySelector = selector => selector === '[data-aws-image-jobs]' ? panel : null;

    let session = {
        accessToken: 'qa-admin-token',
        refreshToken: 'qa-refresh-token',
        tokenType: 'Bearer',
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        user: { fullName: 'QA Admin', email: 'admin@utegear.vn', roles: ['ADMIN'] }
    };

    class MockURL extends URL {
        static createObjectURL() { return `blob:https://utegear.test/mock-${++blobSeq}`; }
        static revokeObjectURL(url) { revokedUrls.push(url); }
    }

    const apiMock = options.api || {
        request: async () => { throw new Error('Live API not expected in FE-01 mock test'); },
        get: async () => { throw new Error('Live API GET not expected in FE-01 mock test'); },
        post: async () => { throw new Error('Live API POST not expected in FE-01 mock test'); }
    };

    const context = vm.createContext({
        URL: MockURL,
        Blob,
        FormData,
        Headers,
        Option: class { constructor(text, value) { this.text = text; this.value = value; } },
        Event,
        CustomEvent: class extends Event { constructor(type, init = {}) { super(type); this.detail = init.detail; } },
        structuredClone,
        crypto,
        setTimeout,
        clearTimeout,
        Date,
        location: new URL('https://utegear.test/admin/products#product-media'),
        document: { addEventListener() {}, querySelectorAll: () => [] },
        addEventListener(type, fn) {
            if (!windowListeners.has(type)) windowListeners.set(type, []);
            windowListeners.get(type).push(fn);
        },
        dispatchEvent(event) {
            for (const fn of (windowListeners.get(event.type) || [])) fn(event);
        },
        fetch: options.fetch || (async () => ({ ok: true, json: async () => structuredClone(contract) })),
        UTEGear: {
            Session: {
                get: () => session,
                save: next => { session = next; },
                clear: () => { session = null; }
            },
            Admin: { id: v => Number(v) },
            API: apiMock
        }
    });
    context.window = context;
    vm.runInContext(scriptCode, context, { filename: 'aws-image-jobs.js' });

    const controller = context.UTEGear.AwsImageJobs.init(root, {
        contract: structuredClone(contract),
        pollIntervalMs: options.pollIntervalMs ?? 5,
        // Normal cases need room for VM/CI scheduling; the deadline test sets its own short window.
        pollTimeoutMs: options.pollTimeoutMs ?? 200,
        transport: options.transport
    });

    const submitFile = (file, scenario = 'success') => {
        elements['[data-aws-mock-scenario]'].value = scenario;
        elements['[data-aws-file-input]'].files = file ? [file] : [];
        elements['[data-aws-upload-form]'].dispatchEvent({ type: 'submit', preventDefault() {} });
    };

    const click = selector => elements[selector].dispatchEvent({ type: 'click', preventDefault() {} });

    const waitFor = async (predicate, timeoutMs = 1000) => {
        const start = Date.now();
        while (!predicate()) {
            if (Date.now() - start > timeoutMs) throw new Error('Timed out waiting for condition');
            await new Promise(resolve => setTimeout(resolve, 5));
        }
    };

    return {
        api: context.UTEGear.AwsImageJobs,
        context,
        root,
        elements,
        controller,
        revokedUrls,
        submitFile,
        click,
        waitFor,
        logout() {
            session = null;
            context.dispatchEvent(new Event('utegear:logout'));
        }
    };
}

test('served AWS image jobs mock JSON matches BE-01 contract exactly', () => {
    assert.equal(servedRaw, contractRaw);
});

test('admin products template preserves Cloudinary form and configures live AWS image jobs section', () => {
    assert.match(templateHtml, /data-media-upload/);
    assert.match(templateHtml, /data-aws-image-jobs\s+data-aws-mode="live"/);
    assert.match(templateHtml, /data-aws-inspect-applied/);
    assert.match(templateHtml, /for="aws-mock-scenario"[\s\S]*id="aws-mock-scenario"/);
    assert.match(templateHtml, /for="aws-upload-file"[\s\S]*id="aws-upload-file"/);
    assert.match(templateHtml, /aws-image-jobs\.js/);
});

test('client validation enforces JPEG/PNG and exact 4 MiB boundary (4.194.304 bytes)', () => {
    const { api } = createHarness();
    assert.throws(() => api.validateFile(null), err => err.code === 'INVALID_REQUEST');
    assert.throws(() => api.validateFile({ name: 'empty.jpg', type: 'image/jpeg', size: 0 }), err => err.code === 'INVALID_REQUEST');
    assert.throws(() => api.validateFile({ name: 'photo.webp', type: 'image/webp', size: 1024 }), err => err.code === 'UNSUPPORTED_FORMAT');
    assert.throws(() => api.validateFile({ name: 'anim.gif', type: 'image/gif', size: 1024 }), err => err.code === 'UNSUPPORTED_FORMAT');
    assert.throws(() => api.validateFile({ name: 'huge.png', type: 'image/png', size: 4194305 }), err => err.code === 'FILE_TOO_LARGE');

    assert.doesNotThrow(() => api.validateFile({ name: 'exact.jpg', type: 'image/jpeg', size: 4194304 }));
    assert.doesNotThrow(() => api.validateFile({ name: 'ok.png', type: 'image/png', size: 51200 }));
});

test('mock upload polls PENDING -> PROCESSING -> READY, renders previews, applies idempotently, and revokes blob URLs on logout', async () => {
    const h = createHarness();
    h.controller.setProduct({ id: 102, name: 'Logitech G102', status: 'ACTIVE', awsPrimaryImage: null });
    assert.equal(h.elements['[data-aws-image-jobs]'].hidden, false);

    h.submitFile({ name: 'mouse.jpg', type: 'image/jpeg', size: 850000, lastModified: 1 }, 'success');
    assert.ok(h.api.isValidUuidV4(h.controller.state.idempotencyKey));

    await h.waitFor(() => h.controller.state.job?.status === 'READY' && !h.elements['[data-aws-preview-grid]'].hidden);
    assert.match(h.elements['[data-aws-preview-thumbnail]'].src, /^blob:/);
    assert.match(h.elements['[data-aws-preview-detail]'].src, /^blob:/);
    assert.match(h.elements['[data-aws-meta-thumbnail]'].textContent, /320×240/);
    assert.match(h.elements['[data-aws-meta-detail]'].textContent, /1200×900/);
    assert.equal(h.elements['[data-aws-apply]'].hidden, false);
    assert.equal(h.elements['[data-aws-apply]'].disabled, false);

    // Apply first time -> version 1
    h.click('[data-aws-apply]');
    await h.waitFor(() => h.controller.state.applied?.imageVersion === 1);
    assert.equal(h.elements['[data-aws-image-version]'].textContent, 'v1');

    // Repeated Apply on same job -> stays version 1 with same appliedAt
    const firstAppliedAt = h.controller.state.applied.appliedAt;
    h.click('[data-aws-apply]');
    await h.waitFor(() => !h.controller.state.busy);
    assert.equal(h.controller.state.applied.imageVersion, 1);
    assert.equal(h.controller.state.applied.appliedAt, firstAppliedAt);

    // Logout clears panel and revokes both preview object URLs
    h.logout();
    assert.equal(h.elements['[data-aws-image-jobs]'].hidden, true);
    assert.equal(h.revokedUrls.length, 2);
});

test('FAILED scenarios (INVALID_IMAGE and PROCESSING_TIMEOUT) show error code and preserve existing applied image', async () => {
    const h = createHarness();
    const existingApplied = { jobId: 'prev-job-01', imageVersion: 1 };
    h.controller.setProduct({ id: 102, name: 'Logitech G102', status: 'ACTIVE', awsPrimaryImage: existingApplied });

    h.submitFile({ name: 'broken.jpg', type: 'image/jpeg', size: 512, lastModified: 2 }, 'invalid_image');
    await h.waitFor(() => h.controller.state.job?.status === 'FAILED');
    assert.equal(h.elements['[data-aws-error-box]'].hidden, false);
    assert.match(h.elements['[data-aws-error-box]'].textContent, /INVALID_IMAGE/);
    assert.equal(h.elements['[data-aws-apply]'].hidden, true);
    assert.equal(h.controller.state.applied.jobId, 'prev-job-01');

    h.submitFile({ name: 'hang.jpg', type: 'image/jpeg', size: 512, lastModified: 3 }, 'processing_timeout');
    await h.waitFor(() => h.controller.state.job?.error?.code === 'PROCESSING_TIMEOUT');
    assert.match(h.elements['[data-aws-error-box]'].textContent, /PROCESSING_TIMEOUT/);
});

test('polling timeout stops after 30s policy window and manual Recheck reaches READY without re-uploading', async () => {
    const h = createHarness({ pollIntervalMs: 5, pollTimeoutMs: 18 });
    h.controller.setProduct({ id: 102, name: 'Logitech G102', status: 'ACTIVE', awsPrimaryImage: null });

    h.submitFile({ name: 'slow.jpg', type: 'image/jpeg', size: 400000, lastModified: 4 }, 'slow_then_ready');
    await h.waitFor(() => !h.controller.state.polling && h.controller.state.job?.status === 'PROCESSING');

    const jobIdBeforeRecheck = h.controller.state.jobId;
    assert.equal(h.elements['[data-aws-recheck]'].hidden, false);
    assert.equal(h.elements['[data-aws-recheck]'].disabled, false);
    assert.match(h.elements['[data-aws-status]'].textContent, /Kiểm tra lại/);

    h.click('[data-aws-recheck]');
    await h.waitFor(() => h.controller.state.job?.status === 'READY');
    assert.equal(h.controller.state.jobId, jobIdBeforeRecheck);
});

test('503 UPLOAD_UNCERTAIN automatically polls returned jobId; 503 SERVICE_UNAVAILABLE retains Idempotency-Key for retry', async () => {
    const h = createHarness();
    h.controller.setProduct({ id: 102, name: 'Logitech G102', status: 'ACTIVE', awsPrimaryImage: null });

    h.submitFile({ name: 'uncertain.jpg', type: 'image/jpeg', size: 120000, lastModified: 5 }, 'upload_uncertain');
    await h.waitFor(() => h.controller.state.job?.status === 'READY');
    assert.ok(h.controller.state.jobId);

    // Reset and test 503 SERVICE_UNAVAILABLE retry with exact same Idempotency-Key
    h.click('[data-aws-new-upload]');
    h.submitFile({ name: 'retry.jpg', type: 'image/jpeg', size: 120000, lastModified: 6 }, 'registration_unknown');
    await h.waitFor(() => h.controller.state.canRetrySameKey === true);

    const savedKey = h.controller.state.idempotencyKey;
    assert.equal(h.elements['[data-aws-retry-upload]'].hidden, false);

    // Retry with same key succeeds and reaches READY
    h.click('[data-aws-retry-upload]');
    await h.waitFor(() => h.controller.state.job?.status === 'READY');
    assert.equal(h.controller.state.idempotencyKey, savedKey);
});

test('409 IMAGE_VERSION_CONFLICT prompts reload via Recheck; INACTIVE product disables Apply', async () => {
    const h = createHarness();
    h.controller.setProduct({ id: 102, name: 'Logitech G102', status: 'ACTIVE', awsPrimaryImage: null });

    h.submitFile({ name: 'conflict.jpg', type: 'image/jpeg', size: 200000, lastModified: 7 }, 'version_conflict');
    await h.waitFor(() => h.controller.state.job?.status === 'READY');

    // First apply fails with 409 IMAGE_VERSION_CONFLICT
    h.click('[data-aws-apply]');
    await h.waitFor(() => !h.controller.state.busy && h.elements['[data-aws-status]'].classList.contains('text-danger'));
    assert.match(h.elements['[data-aws-status]'].textContent, /Kiểm tra lại/);
    assert.equal(h.controller.state.applied, null);

    // Recheck refreshes imageVersion -> subsequent Apply succeeds
    h.click('[data-aws-recheck]');
    await h.waitFor(() => !h.controller.state.busy && h.controller.state.job?.imageVersion === 1);
    h.click('[data-aws-apply]');
    await h.waitFor(() => h.controller.state.applied?.imageVersion === 2);

    // INACTIVE product can view READY preview but Apply button stays disabled
    h.controller.setProduct({ id: 103, name: 'Hidden Gear', status: 'INACTIVE', awsPrimaryImage: null });
    h.submitFile({ name: 'inactive.jpg', type: 'image/jpeg', size: 200000, lastModified: 8 }, 'success');
    await h.waitFor(() => h.controller.state.job?.status === 'READY');
    assert.equal(h.elements['[data-aws-apply]'].disabled, true);
    assert.match(h.elements['[data-aws-error-box]'].textContent, /ACTIVE/);
});

test('switching product cancels active polling and prevents stale responses from leaking across products', async () => {
    const h = createHarness({ pollIntervalMs: 15, pollTimeoutMs: 200 });
    h.controller.setProduct({ id: 102, name: 'Product A', status: 'ACTIVE', awsPrimaryImage: null });
    h.submitFile({ name: 'a.jpg', type: 'image/jpeg', size: 100000, lastModified: 9 }, 'success');
    await h.waitFor(() => h.controller.state.polling === true);

    h.controller.setProduct({ id: 200, name: 'Product B', status: 'ACTIVE', awsPrimaryImage: null });
    assert.equal(h.controller.state.polling, false);
    assert.equal(h.controller.state.jobId, null);
    assert.equal(h.controller.state.product.id, 200);

    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(h.controller.state.job, null);
    assert.equal(h.controller.state.product.id, 200);
});

test('FE-02 live mode uploads via BE-02, polls BE-03, fetches authenticated previews with 401 refresh, and applies via BE-04', async () => {
    const calls = [];
    let pollCount = 0;
    let previewFetchCount = 0;
    const jobId = '44444444-4444-4444-8444-444444444444';

    const api = {
        async request(url, opts) {
            calls.push({ kind: 'request', url, method: opts.method, headers: opts.headers });
            return { productId: 102, jobId, status: 'PENDING', statusUrl: `/api/admin/products/102/aws-image-jobs/${jobId}` };
        },
        async get(url, opts) {
            calls.push({ kind: 'get', url, cache: opts?.cache });
            pollCount += 1;
            if (pollCount === 1) {
                return { productId: 102, jobId, status: 'PROCESSING', input: { contentType: 'image/jpeg', sizeBytes: 50000, width: null, height: null }, outputs: null, error: null, isApplied: false, imageVersion: 0 };
            }
            return {
                productId: 102,
                jobId,
                status: 'READY',
                input: { contentType: 'image/jpeg', sizeBytes: 50000, width: 1600, height: 1200 },
                outputs: {
                    thumbnail: { contentType: 'image/jpeg', width: 320, height: 240, sizeBytes: 12400, previewUrl: `/api/admin/products/102/aws-image-jobs/${jobId}/preview/thumbnail` },
                    detail: { contentType: 'image/jpeg', width: 1200, height: 900, sizeBytes: 84200, previewUrl: `/api/admin/products/102/aws-image-jobs/${jobId}/preview/detail` }
                },
                error: null,
                isApplied: false,
                imageVersion: 0
            };
        },
        async post(url, body, opts) {
            calls.push({ kind: 'post', url, body, opts });
            if (url === '/api/auth/refresh') {
                return {
                    accessToken: 'refreshed-admin-token',
                    refreshToken: 'qa-refresh-token',
                    tokenType: 'Bearer',
                    expiresAt: new Date(Date.now() + 600000).toISOString(),
                    user: { fullName: 'QA Admin', email: 'admin@utegear.vn', roles: ['ADMIN'] }
                };
            }
            return {
                productId: 102,
                jobId,
                status: 'READY',
                isApplied: true,
                imageVersion: 1,
                appliedAt: '2026-12-18T00:00:00Z',
                thumbnailUrl: `/api/products/102/aws-images/${jobId}/thumbnail`,
                detailUrl: `/api/products/102/aws-images/${jobId}/detail`
            };
        }
    };

    const previewHeaders = [];
    const fetchMock = async (url, opts) => {
        previewFetchCount += 1;
        previewHeaders.push(opts?.headers?.Authorization);
        if (previewFetchCount === 1) {
            return { ok: false, status: 401, json: async () => ({ code: 'UNAUTHORIZED', message: 'Token hết hạn' }) };
        }
        return { ok: true, status: 200, blob: async () => new Blob(['jpeg-bytes'], { type: 'image/jpeg' }) };
    };

    const h = createHarness({ mode: 'live', api, fetch: fetchMock });
    assert.equal(h.elements['[data-aws-mock-controls]'].hidden, true);
    assert.equal(h.controller.transport.mode, 'live');

    let appliedEvent = null;
    h.root.addEventListener('utegear:aws-image-applied', event => { appliedEvent = event.detail; });

    const product = { id: 102, name: 'Logitech G102', status: 'ACTIVE', awsPrimaryImage: null };
    h.controller.setProduct(product);
    h.submitFile(new Blob(['img'], { type: 'image/jpeg' }));

    await h.waitFor(() => h.controller.state.job?.status === 'READY' && !h.elements['[data-aws-preview-grid]'].hidden);
    const uploadCall = calls.find(c => c.kind === 'request');
    assert.equal(uploadCall.url, '/api/admin/products/102/aws-image-jobs');
    assert.ok(h.api.isValidUuidV4(uploadCall.headers['Idempotency-Key']));
    assert.ok(calls.some(c => c.kind === 'get' && c.cache === 'no-store'));
    assert.ok(previewHeaders.includes('Bearer refreshed-admin-token'));

    h.click('[data-aws-apply]');
    await h.waitFor(() => h.controller.state.applied?.imageVersion === 1);
    const applyCall = calls.find(c => c.kind === 'post' && c.url.endsWith('/apply'));
    assert.equal(applyCall.body.expectedImageVersion, 0);
    assert.equal(product.awsPrimaryImage.thumbnailUrl, `/api/products/102/aws-images/${jobId}/thumbnail`);
    assert.equal(appliedEvent.applied.jobId, jobId);
});

test('FE-02 live mode retains Idempotency-Key when POST loses network response and lets INACTIVE product inspect applied preview', async () => {
    const keysSeen = [];
    let attempt = 0;
    const jobId = '55555555-5555-4555-8555-555555555555';
    const existingJobId = '66666666-6666-4666-8666-666666666666';

    const api = {
        async request(url, opts) {
            attempt += 1;
            keysSeen.push(opts.headers['Idempotency-Key']);
            if (attempt === 1) {
                throw new TypeError('Failed to fetch');
            }
            return { productId: 102, jobId, status: 'PENDING', statusUrl: `/api/admin/products/102/aws-image-jobs/${jobId}` };
        },
        async get(url) {
            const id = url.includes(existingJobId) ? existingJobId : jobId;
            return {
                productId: id === existingJobId ? 103 : 102,
                jobId: id,
                status: 'READY',
                input: { contentType: 'image/jpeg', sizeBytes: 40000, width: 800, height: 600 },
                outputs: {
                    thumbnail: { contentType: 'image/jpeg', width: 320, height: 240, sizeBytes: 9800, previewUrl: `/api/admin/products/${id === existingJobId ? 103 : 102}/aws-image-jobs/${id}/preview/thumbnail` },
                    detail: { contentType: 'image/jpeg', width: 800, height: 600, sizeBytes: 45200, previewUrl: `/api/admin/products/${id === existingJobId ? 103 : 102}/aws-image-jobs/${id}/preview/detail` }
                },
                error: null,
                isApplied: id === existingJobId,
                imageVersion: id === existingJobId ? 2 : 0
            };
        },
        async post() { throw new Error('Apply should not run in this test'); }
    };

    const fetchMock = async () => ({ ok: true, status: 200, blob: async () => new Blob(['jpeg'], { type: 'image/jpeg' }) });
    const h = createHarness({ mode: 'live', api, fetch: fetchMock });

    h.controller.setProduct({ id: 102, name: 'Active Gear', status: 'ACTIVE', awsPrimaryImage: null });
    h.submitFile(new Blob(['img'], { type: 'image/jpeg' }));
    await h.waitFor(() => h.controller.state.canRetrySameKey === true);
    assert.equal(h.elements['[data-aws-retry-upload]'].hidden, false);

    h.click('[data-aws-retry-upload]');
    await h.waitFor(() => h.controller.state.job?.status === 'READY');
    assert.equal(keysSeen.length, 2);
    assert.equal(keysSeen[0], keysSeen[1]);

    // INACTIVE product with previously applied AWS image (public URLs are null) can inspect authenticated preview
    h.controller.setProduct({
        id: 103,
        name: 'Inactive Gear',
        status: 'INACTIVE',
        awsPrimaryImage: { jobId: existingJobId, thumbnailUrl: null, detailUrl: null, appliedAt: '2026-12-17T00:00:00Z' }
    });
    assert.equal(h.elements['[data-aws-inspect-applied]'].hidden, false);
    assert.match(h.elements['[data-aws-current-applied]'].textContent, /chưa ACTIVE/);

    h.click('[data-aws-inspect-applied]');
    await h.waitFor(() => h.controller.state.job?.jobId === existingJobId && !h.elements['[data-aws-preview-grid]'].hidden);
    assert.equal(h.elements['[data-aws-apply]'].disabled, true);
});
