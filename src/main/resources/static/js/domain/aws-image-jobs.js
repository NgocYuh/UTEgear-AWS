window.UTEGear = window.UTEGear || {};

// FE-01: Admin AWS image jobs UI & state machine (mock-first per BE-01 v1.3, live-ready for FE-02).
UTEGear.AwsImageJobs = {
    MAX_FILE_BYTES: 4 * 1024 * 1024,
    ALLOWED_TYPES: ['image/jpeg', 'image/png'],
    POLL_INTERVAL_MS: 2000,
    POLL_TIMEOUT_MS: 30000,
    MOCK_CONTRACT_URL: '/js/mock/aws-image-jobs.json',
    UUID_V4_PATTERN: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,

    MOCK_SCENARIOS: [
        { id: 'success', label: 'Thành công (PENDING → PROCESSING → READY → Áp dụng)' },
        { id: 'invalid_image', label: 'Ảnh hỏng (FAILED / INVALID_IMAGE)' },
        { id: 'processing_timeout', label: 'Xử lý quá hạn (FAILED / PROCESSING_TIMEOUT)' },
        { id: 'slow_then_ready', label: 'Chờ quá 30 giây → Hiện nút Kiểm tra lại → READY' },
        { id: 'upload_uncertain', label: '503 UPLOAD_UNCERTAIN → Tự tra cứu theo jobId' },
        { id: 'registration_unknown', label: '503 SERVICE_UNAVAILABLE → Giữ key & Thử lại' },
        { id: 'upload_failed', label: '502 UPLOAD_FAILED → Báo lỗi tải lên' },
        { id: 'version_conflict', label: '409 IMAGE_VERSION_CONFLICT khi Áp dụng' },
        { id: 'product_not_active', label: '409 PRODUCT_NOT_ACTIVE khi Áp dụng' }
    ],

    STATUS_META: {
        PENDING: { label: 'Đang chờ xử lý (PENDING)', badgeClass: 'badge bg-secondary' },
        PROCESSING: { label: 'Đang xử lý ảnh (PROCESSING)', badgeClass: 'badge bg-warning text-dark' },
        READY: { label: 'Sẵn sàng xem trước (READY)', badgeClass: 'badge bg-success' },
        FAILED: { label: 'Xử lý thất bại (FAILED)', badgeClass: 'badge bg-danger' }
    },

    ERROR_MESSAGES: {
        INVALID_REQUEST: 'Yêu cầu tải ảnh không hợp lệ.',
        FILE_TOO_LARGE: 'Ảnh vượt quá giới hạn 4 MiB (4.194.304 byte).',
        UNSUPPORTED_FORMAT: 'Chỉ hỗ trợ ảnh tĩnh JPEG hoặc PNG (không hỗ trợ WebP/GIF/APNG).',
        INVALID_IMAGE: 'Không thể đọc tệp ảnh hoặc ảnh đã bị hỏng.',
        IMAGE_TOO_LARGE: 'Kích thước ảnh vượt quá giới hạn 25.000.000 pixel.',
        IDEMPOTENCY_KEY_CONFLICT: 'Mã yêu cầu này đã được dùng cho một tệp khác. Hãy bắt đầu lượt tải mới.',
        PRODUCT_NOT_ACTIVE: 'Chỉ được áp dụng ảnh đại diện cho sản phẩm đang hoạt động (ACTIVE).',
        IMAGE_VERSION_CONFLICT: 'Ảnh đại diện của sản phẩm đã thay đổi ở phiên bản mới hơn. Hãy bấm "Kiểm tra lại" để cập nhật phiên bản trước khi áp dụng.',
        JOB_NOT_READY: 'Tác vụ ảnh chưa ở trạng thái READY.',
        UPLOAD_FAILED: 'Tải ảnh gốc lên S3 thất bại. Bạn có thể chọn ảnh và bắt đầu lượt tải mới.',
        UPLOAD_UNCERTAIN: 'Chưa xác nhận kết quả tải ảnh lên S3. Hệ thống đang kiểm tra trạng thái tác vụ đã đăng ký.',
        SERVICE_UNAVAILABLE: 'Chưa xác nhận đăng ký tác vụ. Hãy bấm "Thử lại cùng mã yêu cầu" với cùng tệp ảnh.',
        OUTPUT_UNAVAILABLE: 'Chưa truy cập được ảnh đã xử lý trong kho đầu ra. Hãy kiểm tra lại sau giây lát.',
        PROCESSING_TIMEOUT: 'Xử lý ảnh quá thời gian cho phép. Hãy báo người phụ trách vận hành và bấm "Kiểm tra lại" sau khi tác vụ được phục hồi.',
        PROCESSING_FAILED: 'Có lỗi trong quá trình xử lý ảnh. Hãy báo người phụ trách vận hành và bấm "Kiểm tra lại" sau khi tác vụ được phục hồi.',
        OUTPUT_WRITE_FAILED: 'Chưa lưu được đủ hai ảnh đầu ra. Hãy báo người phụ trách vận hành và bấm "Kiểm tra lại" sau khi tác vụ được phục hồi.',
        NOT_FOUND: 'Không tìm thấy tác vụ ảnh thuộc sản phẩm này.',
        UNAUTHORIZED: 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
        FORBIDDEN: 'Bạn không có quyền quản trị để thao tác ảnh AWS.'
    },

    generateIdempotencyKey() {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID().toLowerCase();
        }
        const bytes = new Uint8Array(16);
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
            crypto.getRandomValues(bytes);
        } else {
            for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
        }
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        const hex = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    },

    isValidUuidV4(value) {
        return typeof value === 'string' && this.UUID_V4_PATTERN.test(value);
    },

    validateFile(file) {
        if (!file) {
            const error = new Error('Vui lòng chọn tệp ảnh JPEG hoặc PNG.');
            error.code = 'INVALID_REQUEST';
            throw error;
        }
        if (!file.size || file.size <= 0) {
            const error = new Error('Tệp ảnh rỗng, vui lòng chọn tệp hợp lệ.');
            error.code = 'INVALID_REQUEST';
            throw error;
        }
        if (!this.ALLOWED_TYPES.includes(file.type)) {
            const error = new Error(this.ERROR_MESSAGES.UNSUPPORTED_FORMAT);
            error.code = 'UNSUPPORTED_FORMAT';
            throw error;
        }
        if (file.size > this.MAX_FILE_BYTES) {
            const error = new Error(this.ERROR_MESSAGES.FILE_TOO_LARGE);
            error.code = 'FILE_TOO_LARGE';
            throw error;
        }
    },

    formatBytes(bytes) {
        const value = Number(bytes);
        if (!Number.isFinite(value) || value < 0) return '—';
        if (value < 1024) return `${value} B`;
        if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
        return `${(value / (1024 * 1024)).toFixed(2)} MB`;
    },

    describeStatus(status) {
        return this.STATUS_META[status] || { label: status || 'Không rõ', badgeClass: 'badge bg-secondary' };
    },

    describeError(code, fallbackMessage) {
        if (code && this.ERROR_MESSAGES[code]) return this.ERROR_MESSAGES[code];
        return fallbackMessage || 'Đã xảy ra lỗi khi thao tác tác vụ ảnh AWS.';
    },

    makeError(status, body) {
        const code = body?.code || null;
        const message = this.describeError(code, body?.message || `Yêu cầu thất bại (${status})`);
        const error = new Error(message);
        error.status = status;
        error.code = code;
        error.details = body?.details || null;
        return error;
    },

    createMockPreviewSvg(variant, metadata) {
        const isDetail = variant === 'detail';
        const width = metadata?.width || (isDetail ? 1200 : 320);
        const height = metadata?.height || (isDetail ? 900 : 240);
        const title = isDetail ? 'DETAIL PREVIEW (WATERMARK)' : 'THUMBNAIL PREVIEW';
        const sub = `${width} x ${height} px • ${this.formatBytes(metadata?.sizeBytes || 0)}`;
        const watermark = isDetail
            ? '<g opacity="0.75"><rect x="460" y="330" width="150" height="44" rx="8" fill="#0f172a"/><text x="535" y="357" text-anchor="middle" fill="#38bdf8" font-family="sans-serif" font-size="18" font-weight="700">UTEGear</text></g>'
            : '';
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400" width="640" height="400">
            <rect width="640" height="400" fill="${isDetail ? '#e2e8f0' : '#f1f5f9'}"/>
            <rect x="24" y="24" width="592" height="352" rx="14" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
            <text x="320" y="175" text-anchor="middle" fill="#0f172a" font-family="sans-serif" font-size="24" font-weight="700">${title}</text>
            <text x="320" y="212" text-anchor="middle" fill="#475569" font-family="sans-serif" font-size="18">${sub}</text>
            <text x="320" y="245" text-anchor="middle" fill="#64748b" font-family="sans-serif" font-size="14">Mock FE-01 theo hợp đồng BE-01 v1.3</text>
            ${watermark}
        </svg>`;
        return new Blob([svg], { type: 'image/svg+xml' });
    },

    createMockTransport(options = {}) {
        const self = this;
        const contractUrl = options.contractUrl || this.MOCK_CONTRACT_URL;
        const getScenario = options.getScenario || (() => 'success');
        let cachedContract = options.contract ? structuredClone(options.contract) : null;
        const registrations = new Map();
        const jobs = new Map();
        const productVersions = new Map();
        const appliedByProduct = new Map();

        const loadContract = async () => {
            if (cachedContract) return structuredClone(cachedContract);
            const target = new URL(contractUrl, location.origin);
            if (target.origin !== location.origin || !target.pathname.startsWith('/js/mock/')) {
                throw new Error('Chỉ được tải mock JSON từ cùng máy chủ.');
            }
            const response = await fetch(target.pathname, { credentials: 'same-origin', redirect: 'error' });
            if (!response.ok) throw new Error('Không tải được dữ liệu mock BE-01.');
            const json = await response.json();
            if (!json?.api?.upload || !json?.api?.ready || !json?.api?.failed) {
                throw new Error('Tệp mock BE-01 thiếu dữ liệu hợp đồng.');
            }
            cachedContract = json;
            return structuredClone(cachedContract);
        };

        const fingerprint = file => `${file.name || 'image'}:${file.size}:${file.type}:${file.lastModified || 0}`;

        const buildStatusPath = (productId, jobId) => `/api/admin/products/${productId}/aws-image-jobs/${jobId}`;

        const snapshotJob = (record) => {
            const applied = appliedByProduct.get(record.productId) || null;
            const version = productVersions.get(record.productId) || 0;
            return structuredClone({
                productId: record.productId,
                jobId: record.jobId,
                status: record.status,
                createdAt: record.createdAt,
                updatedAt: record.updatedAt,
                input: record.input,
                outputs: record.outputs,
                error: record.error,
                isApplied: Boolean(applied && applied.jobId === record.jobId),
                imageVersion: version
            });
        };

        return {
            mode: 'mock',
            async upload(productId, file, idempotencyKey, context = {}) {
                const contract = await loadContract();
                if (!self.isValidUuidV4(idempotencyKey)) {
                    throw self.makeError(400, contract.api.errors.invalidIdempotencyKey.body);
                }
                const pid = Number(productId);
                const regKey = `${pid}:${idempotencyKey}`;
                const fp = fingerprint(file);
                const scenario = context.scenario || getScenario();
                const existing = registrations.get(regKey);

                if (existing) {
                    if (existing.fingerprint !== fp) {
                        throw self.makeError(409, contract.api.errors.idempotencyConflict.body);
                    }
                    if (existing.pendingRegistrationRetry) {
                        existing.pendingRegistrationRetry = false;
                        const existingJob = jobs.get(existing.jobId);
                        return {
                            productId: pid,
                            jobId: existingJob.jobId,
                            status: existingJob.status,
                            statusUrl: buildStatusPath(pid, existingJob.jobId)
                        };
                    }
                    const existingJob = jobs.get(existing.jobId);
                    return {
                        productId: pid,
                        jobId: existingJob.jobId,
                        status: existingJob.status,
                        statusUrl: buildStatusPath(pid, existingJob.jobId)
                    };
                }

                const now = new Date().toISOString();
                const jobId = self.generateIdempotencyKey();
                const statusUrl = buildStatusPath(pid, jobId);

                const record = {
                    productId: pid,
                    jobId,
                    scenario,
                    status: 'PENDING',
                    pollCount: 0,
                    createdAt: now,
                    updatedAt: now,
                    productStatus: context.productStatus || 'ACTIVE',
                    input: {
                        contentType: file.type,
                        sizeBytes: file.size,
                        width: null,
                        height: null
                    },
                    outputs: null,
                    error: null,
                    conflictRaisedOnce: false
                };

                if (scenario === 'registration_unknown') {
                    jobs.set(jobId, record);
                    registrations.set(regKey, { fingerprint: fp, jobId, pendingRegistrationRetry: true });
                    throw self.makeError(503, contract.api.errors.uploadRegistrationUnknown.body);
                }

                jobs.set(jobId, record);
                registrations.set(regKey, { fingerprint: fp, jobId, pendingRegistrationRetry: false });

                if (scenario === 'upload_failed') {
                    record.status = 'FAILED';
                    record.error = { code: 'UPLOAD_FAILED', message: contract.api.errors.uploadFailed.body.message };
                    throw self.makeError(502, {
                        ...contract.api.errors.uploadFailed.body,
                        details: { jobId, statusUrl }
                    });
                }

                if (scenario === 'upload_uncertain') {
                    throw self.makeError(503, {
                        ...contract.api.errors.uploadUncertain.body,
                        details: { jobId, statusUrl }
                    });
                }

                return { productId: pid, jobId, status: 'PENDING', statusUrl };
            },

            async getJob(productId, jobId, context = {}) {
                const contract = await loadContract();
                const pid = Number(productId);
                const record = jobs.get(jobId);
                if (!record || record.productId !== pid) {
                    throw self.makeError(404, contract.api.errors.confirmedJobMissing.body);
                }

                if (record.status === 'PENDING' || record.status === 'PROCESSING') {
                    record.pollCount += 1;
                    record.updatedAt = new Date().toISOString();

                    if (record.pollCount === 1) {
                        record.status = 'PROCESSING';
                    } else if (record.scenario === 'slow_then_ready' && !context.manualRecheck) {
                        record.status = 'PROCESSING';
                    } else if (record.scenario === 'invalid_image') {
                        record.status = 'FAILED';
                        record.error = structuredClone(contract.api.failed.body.error);
                    } else if (record.scenario === 'processing_timeout') {
                        record.status = 'FAILED';
                        record.error = {
                            code: 'PROCESSING_TIMEOUT',
                            message: self.ERROR_MESSAGES.PROCESSING_TIMEOUT
                        };
                    } else {
                        const readySample = contract.api.ready.body;
                        record.status = 'READY';
                        record.input = {
                            ...record.input,
                            width: readySample.input.width,
                            height: readySample.input.height
                        };
                        record.outputs = {
                            thumbnail: {
                                ...structuredClone(readySample.outputs.thumbnail),
                                previewUrl: `${buildStatusPath(pid, jobId)}/preview/thumbnail`
                            },
                            detail: {
                                ...structuredClone(readySample.outputs.detail),
                                previewUrl: `${buildStatusPath(pid, jobId)}/preview/detail`
                            }
                        };
                        record.error = null;
                    }
                }

                return snapshotJob(record);
            },

            async fetchPreviewBlob(previewUrl, variant, metadata) {
                if (typeof previewUrl !== 'string' || !previewUrl.startsWith('/api/admin/products/')) {
                    throw new Error('Đường dẫn xem trước không hợp lệ.');
                }
                return self.createMockPreviewSvg(variant, metadata);
            },

            async apply(productId, jobId, expectedImageVersion, context = {}) {
                const contract = await loadContract();
                const pid = Number(productId);
                const record = jobs.get(jobId);
                if (!record || record.productId !== pid) {
                    throw self.makeError(404, contract.api.errors.wrongProduct.body);
                }
                if (record.scenario === 'product_not_active' || context.productStatus === 'INACTIVE') {
                    throw self.makeError(409, contract.api.errors.productNotActive.body);
                }
                if (record.status !== 'READY') {
                    throw self.makeError(409, {
                        ...contract.api.errors.applyNotReady.body,
                        details: { jobId, statusUrl: buildStatusPath(pid, jobId) }
                    });
                }

                const existingApplied = appliedByProduct.get(pid);
                const currentVersion = productVersions.get(pid) || 0;

                // Idempotent repeat apply on the same already-applied job keeps appliedAt and imageVersion.
                if (existingApplied && existingApplied.jobId === jobId) {
                    return structuredClone(existingApplied);
                }

                if (record.scenario === 'version_conflict' && !record.conflictRaisedOnce) {
                    record.conflictRaisedOnce = true;
                    productVersions.set(pid, currentVersion + 1);
                    throw self.makeError(409, contract.api.errors.imageVersionConflict.body);
                }

                if (Number(expectedImageVersion) !== currentVersion) {
                    throw self.makeError(409, contract.api.errors.imageVersionConflict.body);
                }

                const nextVersion = currentVersion + 1;
                const applied = {
                    productId: pid,
                    jobId,
                    status: 'READY',
                    isApplied: true,
                    imageVersion: nextVersion,
                    appliedAt: new Date().toISOString(),
                    thumbnailUrl: `/api/products/${pid}/aws-images/${jobId}/thumbnail`,
                    detailUrl: `/api/products/${pid}/aws-images/${jobId}/detail`
                };
                productVersions.set(pid, nextVersion);
                appliedByProduct.set(pid, applied);
                return structuredClone(applied);
            }
        };
    },

    createLiveTransport() {
        const self = this;
        return {
            mode: 'live',
            async upload(productId, file, idempotencyKey) {
                const body = new FormData();
                body.set('file', file);
                return UTEGear.API.request(`/api/admin/products/${UTEGear.Admin.id(productId)}/aws-image-jobs`, {
                    method: 'POST',
                    body,
                    headers: { 'Idempotency-Key': idempotencyKey }
                });
            },
            async getJob(productId, jobId) {
                return UTEGear.API.get(`/api/admin/products/${UTEGear.Admin.id(productId)}/aws-image-jobs/${encodeURIComponent(jobId)}`, {
                    cache: 'no-store'
                });
            },
            async fetchPreviewBlob(previewUrl) {
                const target = new URL(previewUrl, location.origin);
                if (target.origin !== location.origin || !target.pathname.startsWith('/api/admin/products/')) {
                    throw new Error('Chỉ được tải ảnh xem trước cùng máy chủ.');
                }
                const runFetch = async (token) => fetch(target.pathname + target.search, {
                    method: 'GET',
                    headers: { Authorization: `Bearer ${token}` },
                    credentials: 'same-origin',
                    redirect: 'error',
                    cache: 'no-store'
                });
                const session = UTEGear.Session.get();
                if (!session?.accessToken) throw self.makeError(401, { code: 'UNAUTHORIZED' });
                let response = await runFetch(session.accessToken);
                if (response.status === 401 && session.refreshToken && typeof UTEGear.API?.post === 'function') {
                    try {
                        const refreshed = await UTEGear.API.post('/api/auth/refresh', { refreshToken: session.refreshToken }, { public: true });
                        if (refreshed?.accessToken && typeof UTEGear.Session.save === 'function') {
                            UTEGear.Session.save(refreshed);
                            response = await runFetch(refreshed.accessToken);
                        }
                    } catch {
                        // Refresh failed; fall through to clear session and report 401.
                    }
                }
                if (!response.ok) {
                    let payload = null;
                    try { payload = await response.json(); } catch { /* ignore non-JSON body */ }
                    if (response.status === 401) {
                        UTEGear.Session.clear?.();
                    }
                    throw self.makeError(response.status, payload);
                }
                return response.blob();
            },
            async apply(productId, jobId, expectedImageVersion) {
                return UTEGear.API.post(
                    `/api/admin/products/${UTEGear.Admin.id(productId)}/aws-image-jobs/${encodeURIComponent(jobId)}/apply`,
                    { expectedImageVersion: Number(expectedImageVersion) }
                );
            }
        };
    },

    init(root, options = {}) {
        const panel = root.querySelector('[data-aws-image-jobs]');
        if (!panel) return null;

        const form = panel.querySelector('[data-aws-upload-form]');
        const fileInput = panel.querySelector('[data-aws-file-input]');
        const scenarioSelect = panel.querySelector('[data-aws-mock-scenario]');
        const scenarioWrap = panel.querySelector('[data-aws-mock-controls]');
        const modeBadgeEl = panel.querySelector('[data-aws-mode-badge]');
        const submitBtn = panel.querySelector('[data-aws-upload-submit]');
        const retryUploadBtn = panel.querySelector('[data-aws-retry-upload]');
        const recheckBtn = panel.querySelector('[data-aws-recheck]');
        const inspectAppliedBtn = panel.querySelector('[data-aws-inspect-applied]');
        const applyBtn = panel.querySelector('[data-aws-apply]');
        const resetJobBtn = panel.querySelector('[data-aws-new-upload]');
        const statusEl = panel.querySelector('[data-aws-status]');
        const currentAppliedEl = panel.querySelector('[data-aws-current-applied]');
        const jobSummaryEl = panel.querySelector('[data-aws-job-summary]');
        const jobIdEl = panel.querySelector('[data-aws-job-id]');
        const badgeEl = panel.querySelector('[data-aws-job-badge]');
        const versionEl = panel.querySelector('[data-aws-image-version]');
        const errorBoxEl = panel.querySelector('[data-aws-error-box]');
        const previewGridEl = panel.querySelector('[data-aws-preview-grid]');
        const thumbImg = panel.querySelector('[data-aws-preview-thumbnail]');
        const thumbMeta = panel.querySelector('[data-aws-meta-thumbnail]');
        const detailImg = panel.querySelector('[data-aws-preview-detail]');
        const detailMeta = panel.querySelector('[data-aws-meta-detail]');

        const pollIntervalMs = Number.isFinite(options.pollIntervalMs) ? options.pollIntervalMs : this.POLL_INTERVAL_MS;
        const pollTimeoutMs = Number.isFinite(options.pollTimeoutMs) ? options.pollTimeoutMs : this.POLL_TIMEOUT_MS;
        const mode = options.mode || panel.dataset.awsMode || 'live';
        const transport = options.transport || (mode === 'live'
            ? this.createLiveTransport()
            : this.createMockTransport({
                contract: options.contract,
                contractUrl: options.contractUrl,
                getScenario: () => scenarioSelect?.value || 'success'
            }));

        if (scenarioSelect && scenarioSelect.options.length === 0) {
            this.MOCK_SCENARIOS.forEach(item => scenarioSelect.add(new Option(item.label, item.id)));
        }
        if (scenarioWrap) scenarioWrap.hidden = transport.mode !== 'mock';
        if (modeBadgeEl) {
            modeBadgeEl.textContent = transport.mode === 'mock' ? 'Mock BE-01 v1.3' : 'AWS S3 • Lambda • DynamoDB';
            modeBadgeEl.className = transport.mode === 'mock' ? 'badge bg-info text-dark' : 'badge bg-primary';
        }

        const state = {
            product: null,
            revision: 0,
            busy: false,
            polling: false,
            pollTimer: null,
            pollDeadline: 0,
            pendingFile: null,
            idempotencyKey: null,
            canRetrySameKey: false,
            jobId: null,
            job: null,
            applied: null,
            objectUrls: { thumbnail: null, detail: null }
        };

        const authorized = () => Boolean(UTEGear.Session.get()?.user?.roles?.includes('ADMIN'));

        const setStatus = (message, isError = false) => {
            if (!statusEl) return;
            statusEl.textContent = message || '';
            statusEl.classList.toggle('text-danger', Boolean(isError));
            panel.setAttribute('aria-busy', String(state.busy || state.polling));
        };

        const stopPolling = () => {
            if (state.pollTimer != null) {
                clearTimeout(state.pollTimer);
                state.pollTimer = null;
            }
            state.polling = false;
            panel.setAttribute('aria-busy', String(state.busy));
        };

        const revokePreviews = () => {
            for (const key of ['thumbnail', 'detail']) {
                if (state.objectUrls[key] && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
                    URL.revokeObjectURL(state.objectUrls[key]);
                }
                state.objectUrls[key] = null;
            }
            if (thumbImg) thumbImg.removeAttribute('src');
            if (detailImg) detailImg.removeAttribute('src');
            if (thumbMeta) thumbMeta.textContent = '';
            if (detailMeta) detailMeta.textContent = '';
            if (previewGridEl) previewGridEl.hidden = true;
        };

        const renderAppliedBanner = () => {
            if (!currentAppliedEl) return;
            const current = state.applied || state.product?.awsPrimaryImage || null;
            if (!current) {
                currentAppliedEl.textContent = 'Sản phẩm chưa áp dụng ảnh AWS (đang dùng ảnh Cloudinary hiện có).';
                return;
            }
            const ver = state.applied?.imageVersion != null
                ? ` • Phiên bản v${state.applied.imageVersion}`
                : (state.job?.imageVersion != null ? ` • Phiên bản v${state.job.imageVersion}` : '');
            if (state.product && state.product.status !== 'ACTIVE') {
                currentAppliedEl.textContent = `Đang lưu tham chiếu ảnh AWS (job ${current.jobId})${ver}. Sản phẩm chưa ACTIVE nên ảnh chưa công bố ra cửa hàng.`;
                return;
            }
            currentAppliedEl.textContent = `Đang áp dụng ảnh AWS (job ${current.jobId})${ver}.`;
        };

        const syncButtons = () => {
            const hasProduct = Boolean(state.product) && authorized();
            const isActiveProduct = state.product?.status === 'ACTIVE';
            const isReady = state.job?.status === 'READY';
            const isTerminal = state.job?.status === 'READY' || state.job?.status === 'FAILED';
            const appliedJobId = (state.applied || state.product?.awsPrimaryImage)?.jobId || null;
            const canInspectApplied = Boolean(appliedJobId) && (state.jobId !== appliedJobId || !isReady);

            if (submitBtn) submitBtn.disabled = !hasProduct || state.busy || state.polling || state.canRetrySameKey;
            if (fileInput) fileInput.disabled = !hasProduct || state.busy || state.polling;
            if (retryUploadBtn) {
                retryUploadBtn.hidden = !state.canRetrySameKey;
                retryUploadBtn.disabled = !hasProduct || state.busy || state.polling;
            }
            if (recheckBtn) {
                recheckBtn.hidden = !state.jobId;
                recheckBtn.disabled = !hasProduct || state.busy || state.polling;
            }
            if (inspectAppliedBtn) {
                inspectAppliedBtn.hidden = !canInspectApplied;
                inspectAppliedBtn.disabled = !hasProduct || state.busy || state.polling;
            }
            if (applyBtn) {
                applyBtn.hidden = !isReady;
                applyBtn.disabled = !hasProduct || state.busy || state.polling || !isReady || !isActiveProduct;
                applyBtn.textContent = state.job?.isApplied ? 'Đã áp dụng (Áp dụng lại)' : 'Áp dụng ảnh';
            }
            if (resetJobBtn) {
                resetJobBtn.hidden = !state.jobId && !state.canRetrySameKey;
                resetJobBtn.disabled = !hasProduct || state.busy || state.polling || (!isTerminal && !state.canRetrySameKey && !state.jobId);
            }
        };

        const renderJob = () => {
            renderAppliedBanner();
            if (!state.jobId && !state.job) {
                if (jobSummaryEl) jobSummaryEl.hidden = true;
                if (errorBoxEl) { errorBoxEl.hidden = true; errorBoxEl.textContent = ''; }
                syncButtons();
                return;
            }
            if (jobSummaryEl) jobSummaryEl.hidden = false;
            if (jobIdEl) jobIdEl.textContent = state.jobId || state.job?.jobId || '—';

            const currentStatus = state.job?.status || 'PENDING';
            const meta = this.describeStatus(currentStatus);
            if (badgeEl) {
                badgeEl.textContent = meta.label;
                badgeEl.className = meta.badgeClass;
            }
            if (versionEl) {
                const v = state.job?.imageVersion;
                versionEl.textContent = v == null ? '—' : `v${v}`;
            }

            if (errorBoxEl) {
                if (state.job?.status === 'FAILED' && state.job?.error) {
                    const code = state.job.error.code || 'PROCESSING_FAILED';
                    errorBoxEl.textContent = `[${code}] ${this.describeError(code, state.job.error.message)}`;
                    errorBoxEl.hidden = false;
                } else if (state.product && state.product.status !== 'ACTIVE' && currentStatus === 'READY') {
                    errorBoxEl.textContent = this.ERROR_MESSAGES.PRODUCT_NOT_ACTIVE;
                    errorBoxEl.hidden = false;
                } else {
                    errorBoxEl.hidden = true;
                    errorBoxEl.textContent = '';
                }
            }
            syncButtons();
        };

        const loadPreviews = async (job, revision) => {
            if (!job?.outputs?.thumbnail?.previewUrl || !job?.outputs?.detail?.previewUrl) return;
            revokePreviews();
            try {
                const [thumbBlob, detailBlob] = await Promise.all([
                    transport.fetchPreviewBlob(job.outputs.thumbnail.previewUrl, 'thumbnail', job.outputs.thumbnail),
                    transport.fetchPreviewBlob(job.outputs.detail.previewUrl, 'detail', job.outputs.detail)
                ]);
                if (revision !== state.revision || !authorized()) return;
                if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
                    state.objectUrls.thumbnail = URL.createObjectURL(thumbBlob);
                    state.objectUrls.detail = URL.createObjectURL(detailBlob);
                }
                if (thumbImg && state.objectUrls.thumbnail) thumbImg.src = state.objectUrls.thumbnail;
                if (detailImg && state.objectUrls.detail) detailImg.src = state.objectUrls.detail;
                if (thumbMeta) {
                    const t = job.outputs.thumbnail;
                    thumbMeta.textContent = `${t.width}×${t.height} px • ${this.formatBytes(t.sizeBytes)}`;
                }
                if (detailMeta) {
                    const d = job.outputs.detail;
                    detailMeta.textContent = `${d.width}×${d.height} px • ${this.formatBytes(d.sizeBytes)}`;
                }
                if (previewGridEl) previewGridEl.hidden = false;
            } catch (error) {
                if (revision !== state.revision) return;
                setStatus(this.describeError(error.code, error.message), true);
            }
        };

        const checkOnce = async ({ manualRecheck = false, scheduleNext = false } = {}) => {
            if (!state.product || !state.jobId || !authorized()) return;
            const currentRevision = state.revision;
            try {
                const job = await transport.getJob(state.product.id, state.jobId, { manualRecheck });
                if (currentRevision !== state.revision || !authorized()) return;
                state.job = job;
                // Recovery can reopen the same job. Never display previews from its previous attempt.
                if (job.status !== 'READY') revokePreviews();
                if (job.isApplied) {
                    state.applied = {
                        jobId: job.jobId,
                        imageVersion: job.imageVersion
                    };
                }
                renderJob();

                if (job.status === 'READY') {
                    stopPolling();
                    setStatus('Ảnh đã xử lý xong. Hãy xem trước thumbnail và ảnh chi tiết rồi bấm "Áp dụng ảnh".');
                    await loadPreviews(job, currentRevision);
                    syncButtons();
                    return;
                }

                if (job.status === 'FAILED') {
                    stopPolling();
                    revokePreviews();
                    const code = job.error?.code || 'PROCESSING_FAILED';
                    setStatus(`Tác vụ thất bại (${code}). Ảnh đang hiển thị không bị thay đổi.`, true);
                    syncButtons();
                    return;
                }

                if (scheduleNext) {
                    if (Date.now() >= state.pollDeadline) {
                        stopPolling();
                        setStatus('Đang xử lý (đã quá 30 giây). Hãy bấm "Kiểm tra lại" để xem trạng thái mới nhất.');
                        syncButtons();
                        return;
                    }
                    setStatus(`Đang xử lý ảnh (${job.status})… Tự động kiểm tra mỗi ${Math.round(pollIntervalMs / 1000)} giây.`);
                    state.pollTimer = setTimeout(() => {
                        checkOnce({ manualRecheck: false, scheduleNext: true });
                    }, pollIntervalMs);
                } else {
                    setStatus(`Trạng thái hiện tại: ${job.status}. Bạn có thể bấm "Kiểm tra lại" sau giây lát.`);
                    syncButtons();
                }
            } catch (error) {
                if (currentRevision !== state.revision) return;
                stopPolling();
                if (error.status === 404) {
                    setStatus('Không tìm thấy tác vụ đã cấp (404). Hệ thống giữ nguyên mã yêu cầu để bạn kiểm tra hoặc thử lại với cùng tệp.', true);
                    if (state.pendingFile && state.idempotencyKey) state.canRetrySameKey = true;
                } else {
                    setStatus(this.describeError(error.code, error.message), true);
                }
                syncButtons();
            }
        };

        const startPolling = (jobId, initialMessage) => {
            stopPolling();
            state.jobId = jobId;
            state.polling = true;
            state.pollDeadline = Date.now() + pollTimeoutMs;
            renderJob();
            setStatus(initialMessage || 'Đã tiếp nhận ảnh. Đang theo dõi tiến trình xử lý AWS…');
            syncButtons();
            state.pollTimer = setTimeout(() => {
                checkOnce({ manualRecheck: false, scheduleNext: true });
            }, pollIntervalMs);
        };

        const submitUpload = async (file, key) => {
            if (!state.product || !authorized() || state.busy || state.polling) return;
            const currentRevision = state.revision;
            state.busy = true;
            state.canRetrySameKey = false;
            revokePreviews();
            setStatus('Đang tải ảnh gốc lên AWS S3…');
            syncButtons();

            try {
                const receipt = await transport.upload(state.product.id, file, key, {
                    scenario: scenarioSelect?.value || 'success',
                    productStatus: state.product.status
                });
                if (currentRevision !== state.revision || !authorized()) return;
                state.busy = false;
                state.job = {
                    productId: receipt.productId,
                    jobId: receipt.jobId,
                    status: receipt.status || 'PENDING',
                    outputs: null,
                    error: null,
                    isApplied: false,
                    imageVersion: state.job?.imageVersion ?? 0
                };
                startPolling(receipt.jobId, `Đã tạo tác vụ ${receipt.jobId}. Đang chờ AWS Lambda xử lý…`);
            } catch (error) {
                if (currentRevision !== state.revision) return;
                state.busy = false;

                if (error.status === 503 && error.code === 'UPLOAD_UNCERTAIN' && error.details?.jobId) {
                    state.job = {
                        productId: state.product.id,
                        jobId: error.details.jobId,
                        status: 'PENDING',
                        outputs: null,
                        error: null,
                        isApplied: false,
                        imageVersion: state.job?.imageVersion ?? 0
                    };
                    startPolling(error.details.jobId, this.ERROR_MESSAGES.UPLOAD_UNCERTAIN);
                    return;
                }

                if (error.status === 503 && error.code === 'SERVICE_UNAVAILABLE') {
                    state.canRetrySameKey = true;
                    setStatus(this.ERROR_MESSAGES.SERVICE_UNAVAILABLE, true);
                    renderJob();
                    return;
                }

                if (error.status === 502 && error.code === 'UPLOAD_FAILED') {
                    state.jobId = error.details?.jobId || null;
                    state.job = state.jobId ? {
                        productId: state.product.id,
                        jobId: state.jobId,
                        status: 'FAILED',
                        outputs: null,
                        error: { code: 'UPLOAD_FAILED', message: error.message },
                        isApplied: false,
                        imageVersion: state.job?.imageVersion ?? 0
                    } : null;
                    state.idempotencyKey = null;
                    setStatus(this.ERROR_MESSAGES.UPLOAD_FAILED, true);
                    renderJob();
                    return;
                }

                if (!error.status && state.pendingFile && state.idempotencyKey) {
                    state.canRetrySameKey = true;
                    setStatus('Mất phản hồi từ máy chủ khi tải ảnh. Hãy bấm "Thử lại cùng mã yêu cầu" với cùng tệp để tránh tạo tác vụ trùng.', true);
                    renderJob();
                    return;
                }

                setStatus(this.describeError(error.code, error.message), true);
                renderJob();
            }
        };

        const resetJobState = (keepProduct = true) => {
            stopPolling();
            revokePreviews();
            state.busy = false;
            state.pendingFile = null;
            state.idempotencyKey = null;
            state.canRetrySameKey = false;
            state.jobId = null;
            state.job = null;
            if (!keepProduct) {
                state.product = null;
                state.applied = null;
            }
            if (form) form.reset();
            renderJob();
        };

        const setProduct = (product) => {
            state.revision += 1;
            resetJobState(false);
            if (!product || !authorized()) {
                panel.hidden = true;
                setStatus('');
                return;
            }
            state.product = product;
            state.applied = product.awsPrimaryImage || null;
            panel.hidden = false;
            renderJob();
            setStatus(transport.mode === 'mock'
                ? 'Chế độ Mock FE-01: chọn ảnh JPG/PNG (≤ 4 MiB) và kịch bản để thử luồng xử lý AWS.'
                : 'Chọn ảnh JPG/PNG (≤ 4 MiB) để tạo thumbnail 320 px và ảnh chi tiết có watermark qua AWS.');
            syncButtons();
        };

        if (form) {
            form.addEventListener('submit', event => {
                event.preventDefault();
                if (!state.product || !authorized() || state.busy || state.polling) return;
                const file = fileInput?.files?.[0];
                try {
                    this.validateFile(file);
                } catch (error) {
                    setStatus(error.message, true);
                    return;
                }
                state.pendingFile = file;
                state.idempotencyKey = this.generateIdempotencyKey();
                submitUpload(state.pendingFile, state.idempotencyKey);
            });
        }

        if (retryUploadBtn) {
            retryUploadBtn.addEventListener('click', () => {
                if (!state.pendingFile || !state.idempotencyKey) return;
                submitUpload(state.pendingFile, state.idempotencyKey);
            });
        }

        if (recheckBtn) {
            recheckBtn.addEventListener('click', async () => {
                if (!state.jobId || state.busy || state.polling) return;
                state.busy = true;
                setStatus('Đang kiểm tra lại trạng thái tác vụ…');
                syncButtons();
                try {
                    await checkOnce({ manualRecheck: true, scheduleNext: false });
                } finally {
                    state.busy = false;
                    syncButtons();
                }
            });
        }

        if (inspectAppliedBtn) {
            inspectAppliedBtn.addEventListener('click', async () => {
                const appliedJobId = (state.applied || state.product?.awsPrimaryImage)?.jobId;
                if (!state.product || !appliedJobId || !authorized() || state.busy || state.polling) return;
                state.busy = true;
                state.jobId = appliedJobId;
                setStatus(`Đang tải trạng thái và ảnh xem trước của tác vụ ${appliedJobId}…`);
                renderJob();
                try {
                    await checkOnce({ manualRecheck: true, scheduleNext: false });
                } finally {
                    state.busy = false;
                    syncButtons();
                }
            });
        }

        if (applyBtn) {
            applyBtn.addEventListener('click', async () => {
                if (!state.product || !state.jobId || state.job?.status !== 'READY' || state.busy || state.polling) return;
                const currentRevision = state.revision;
                const expectedVersion = state.job?.imageVersion ?? 0;
                state.busy = true;
                setStatus('Đang áp dụng ảnh AWS làm ảnh đại diện sản phẩm…');
                syncButtons();
                try {
                    const result = await transport.apply(state.product.id, state.jobId, expectedVersion, {
                        productStatus: state.product.status
                    });
                    if (currentRevision !== state.revision || !authorized()) return;
                    state.applied = result;
                    state.product.awsPrimaryImage = {
                        jobId: result.jobId,
                        thumbnailUrl: result.thumbnailUrl,
                        detailUrl: result.detailUrl,
                        appliedAt: result.appliedAt
                    };
                    state.job = {
                        ...state.job,
                        isApplied: true,
                        imageVersion: result.imageVersion
                    };
                    root.dispatchEvent(new CustomEvent('utegear:aws-image-applied', {
                        detail: { productId: state.product.id, applied: result }
                    }));
                    setStatus(`Đã áp dụng ảnh AWS (phiên bản v${result.imageVersion}). Ảnh cũ sẽ không còn hiển thị làm ảnh chính.`);
                    renderJob();
                } catch (error) {
                    if (currentRevision !== state.revision) return;
                    setStatus(this.describeError(error.code, error.message), true);
                } finally {
                    if (currentRevision === state.revision) {
                        state.busy = false;
                        syncButtons();
                    }
                }
            });
        }

        if (resetJobBtn) {
            resetJobBtn.addEventListener('click', () => {
                state.revision += 1;
                resetJobState(true);
                setStatus('Đã đặt lại tác vụ. Chọn ảnh mới để bắt đầu lượt tải mới.');
            });
        }

        root.addEventListener('utegear:media-product-change', event => {
            setProduct(event.detail?.product || null);
        });
        window.addEventListener('utegear:logout', () => setProduct(null));

        const controller = {
            state,
            transport,
            setProduct,
            checkOnce,
            reset: () => setProduct(null)
        };
        this.lastController = controller;
        return controller;
    }
};

document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-media-manager]').forEach(root => UTEGear.AwsImageJobs.init(root));
});
