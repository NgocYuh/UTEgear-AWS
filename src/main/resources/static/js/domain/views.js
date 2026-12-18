window.UTEGear = window.UTEGear || {};

UTEGear.Views = {
    node(tag, text, className) {
        const el = document.createElement(tag);
        if (text != null) el.textContent = String(text);
        if (className) el.className = className;
        return el;
    },
    money(value) { return UTEGear.Utils.formatPrice(value); },
    status(root, message, error = false) {
        const status = root.querySelector('[data-view-status]');
        if (status) { status.textContent = message; status.classList.toggle('text-danger', error); }
        root.setAttribute('aria-busy', 'false');
    },
    async action(button, work, root) {
        if (button.disabled) return;
        button.disabled = true;
        try { await work(); }
        catch (error) { this.status(root, error.message, true); }
        finally { button.disabled = false; }
    },
    async buyNow(root) {
        const button = root.querySelector('[data-detail-buy-now]');
        if (!button || button.disabled || root.dataset.purchaseBusy) return;
        if (!UTEGear.Session.get()) {
            location.href = '/login?redirect=' + encodeURIComponent(location.pathname + location.search);
            return;
        }
        const option = root.querySelector('[data-detail-variant]').selectedOptions[0];
        const quantity = Number(root.querySelector('#quantity').value);
        if (root.dataset.stockReady !== 'true' || !option || !Number.isInteger(quantity)
            || quantity < 1 || quantity > Number(option.dataset.stock)) {
            this.status(root, 'Vui lòng chọn số lượng phù hợp với tồn kho.', true);
            return;
        }
        root.dataset.purchaseBusy = 'true';
        const add = root.querySelector('[data-detail-add]');
        button.disabled = true; add.disabled = true;
        try {
            await UTEGear.Cart.add({ productId: root.dataset.productId, variantId: option.value, quantity });
            if (typeof sessionStorage !== 'undefined') {
                sessionStorage.setItem('utegear_checkout_selected_variants', JSON.stringify([Number(option.value)]));
            }
            location.href = '/checkout';
        } catch (error) { this.status(root, error.message, true); }
        finally {
            delete root.dataset.purchaseBusy;
            root.syncPurchaseButtons?.();
        }
    },
    button(text, work, root, className = 'btn btn-outline-primary') {
        const button = this.node('button', text, className);
        button.type = 'button';
        button.addEventListener('click', () => this.action(button, work, root));
        return button;
    },
    productLink(product) {
        const link = this.node('a', product.name);
        link.href = '/products/' + UTEGear.Cart.id(product.id);
        return link;
    },
    image(url, name) {
        const image = this.node('img');
        // Use an actual URL for DOM assignment, not HTML-escaped markup.
        try {
            const target = new URL(url || '/images/placeholder.svg', location.origin);
            image.src = target.protocol === 'https:' || target.origin === location.origin ? target.href : '/images/placeholder.svg';
        } catch { image.src = '/images/placeholder.svg'; }
        image.alt = name || '';
        image.width = 80; image.height = 80;
        image.className = 'rounded object-fit-contain';
        image.onerror = () => { image.onerror = null; image.src = '/images/placeholder.svg'; };
        return image;
    },
    async cart(root, currentCart = null) {
        const cart = currentCart || await UTEGear.Cart.get();
        if (!UTEGear.Session.get()) return;
        const list = root.querySelector('[data-view-items]');
        list.replaceChildren();

        const hasStorage = typeof sessionStorage !== 'undefined';
        let savedSelected = [];
        if (hasStorage) {
            try {
                savedSelected = JSON.parse(sessionStorage.getItem('utegear_checkout_selected_variants') || '[]');
            } catch (e) { savedSelected = []; }
        }
        const isSelected = (variantId) => {
            if (!Array.isArray(savedSelected) || savedSelected.length === 0) return true;
            return savedSelected.includes(Number(variantId));
        };

        const itemCheckboxes = [];
        let selectAllCheck = null;
        if (cart.items.length) {
            const bar = this.node('div', null, 'surface-card p-3 mb-3 d-flex align-items-center justify-content-between rounded border');
            const label = this.node('label', null, 'form-check-label d-flex align-items-center gap-2 fw-semibold cursor-pointer mb-0');
            selectAllCheck = this.node('input', null, 'form-check-input');
            selectAllCheck.type = 'checkbox';
            selectAllCheck.id = 'cart-select-all';
            label.append(selectAllCheck, this.node('span', `Chọn tất cả (${cart.items.length} sản phẩm)`));
            bar.append(label);
            list.append(bar);
        }

        for (const item of cart.items) {
            const row = this.node('article', null, 'surface-card p-3 mb-3 d-flex flex-wrap align-items-center gap-3');

            const checkWrapper = this.node('div', null, 'd-flex align-items-center');
            const check = this.node('input', null, 'form-check-input cart-item-check');
            check.type = 'checkbox';
            check.dataset.variantId = String(item.variantId);
            check.dataset.itemId = String(item.id);
            check.dataset.lineTotal = String(item.lineTotal);
            check.checked = isSelected(item.variantId);
            checkWrapper.append(check);
            itemCheckboxes.push(check);

            row.append(checkWrapper);
            row.append(this.image(item.product.awsPrimaryImage?.thumbnailUrl || item.product.primaryImage?.secureUrl, item.product.name));
            const info = this.node('div', null, 'flex-grow-1');
            info.append(this.productLink(item.product), this.node('p', Object.entries(item.variant.optionValues || {}).map(([k, v]) => `${k}: ${v}`).join(', ')));
            info.append(this.node('p', this.money(item.unitPrice)));
            const label = this.node('label', 'Số lượng', 'form-label');
            const quantity = this.node('input');
            quantity.type = 'number'; quantity.min = '1'; quantity.step = '1'; quantity.value = item.quantity;
            if (item.available) quantity.max = String(item.availableStock);
            quantity.id = 'cart-quantity-' + UTEGear.Cart.id(item.id); quantity.className = 'form-control';
            label.htmlFor = quantity.id;
            const quantityStatus = this.node('span', '', 'small text-muted d-block mt-1');
            quantityStatus.setAttribute('aria-live', 'polite');
            info.append(label, quantity, quantityStatus);
            if (!item.available) info.append(this.node('p', 'Không đủ hàng; vui lòng giảm số lượng hoặc xóa sản phẩm.', 'text-danger'));
            row.append(info, this.node('strong', this.money(item.lineTotal)));
            let updateTimer = null;
            let updating = false;
            const updateQuantity = async () => {
                if (updating || !quantity.reportValidity()) return;
                const nextQuantity = Number(quantity.value);
                if (nextQuantity === item.quantity) return;
                updating = true;
                quantity.disabled = true;
                row.setAttribute('aria-busy', 'true');
                quantityStatus.textContent = 'Đang cập nhật số lượng…';
                this.status(root, 'Đang cập nhật số lượng…');
                try {
                    const updatedCart = await UTEGear.Cart.update(item.id, nextQuantity);
                    await this.cart(root, updatedCart);
                } catch (error) {
                    quantity.value = item.quantity;
                    quantityStatus.textContent = 'Không thể cập nhật số lượng.';
                    this.status(root, error.message, true);
                } finally {
                    updating = false;
                    quantity.disabled = false;
                    row.removeAttribute('aria-busy');
                }
            };
            const scheduleQuantityUpdate = () => {
                clearTimeout(updateTimer);
                if (!quantity.reportValidity()) return;
                updateTimer = setTimeout(updateQuantity, 350);
            };
            quantity.addEventListener('input', scheduleQuantityUpdate);
            quantity.addEventListener('change', () => {
                clearTimeout(updateTimer);
                updateQuantity();
            });
            quantity.addEventListener('keydown', event => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    clearTimeout(updateTimer);
                    updateQuantity();
                }
            });
            row.append(this.button('Xóa', async () => { await UTEGear.Cart.remove(item.id); await this.cart(root); }, root));
            list.append(row);
        }
        UTEGear.Cart.badges(cart);

        const controls = root.querySelector('[data-view-actions]'); controls.replaceChildren();
        let checkoutLink = null;
        if (cart.items.length) {
            controls.append(this.button('Xóa toàn bộ giỏ', async () => { await UTEGear.Cart.clear(); await this.cart(root); }, root));
            checkoutLink = this.node('a', 'Thanh toán', 'btn btn-utama');
            checkoutLink.href = '/checkout';
            checkoutLink.addEventListener('click', (e) => {
                const checked = itemCheckboxes.filter(cb => cb.checked);
                if (checked.length === 0) {
                    e.preventDefault();
                    this.status(root, 'Vui lòng chọn ít nhất 1 sản phẩm để thanh toán.', true);
                }
            });
            controls.append(checkoutLink);
        }

        const syncSelection = () => {
            const checked = itemCheckboxes.filter(cb => cb.checked);
            if (selectAllCheck) {
                selectAllCheck.checked = itemCheckboxes.length > 0 && checked.length === itemCheckboxes.length;
                selectAllCheck.indeterminate = checked.length > 0 && checked.length < itemCheckboxes.length;
            }
            const selectedIds = checked.map(cb => Number(cb.dataset.variantId));
            if (hasStorage) {
                sessionStorage.setItem('utegear_checkout_selected_variants', JSON.stringify(selectedIds));
            }
            const sum = checked.reduce((acc, cb) => acc + Number(cb.dataset.lineTotal || 0), 0);
            const totalEl = root.querySelector('[data-view-total]');
            if (totalEl) totalEl.textContent = this.money(sum);

            if (checkoutLink) {
                checkoutLink.textContent = checked.length > 0 ? `Thanh toán (${checked.length})` : 'Thanh toán (0)';
                if (checked.length === 0) {
                    checkoutLink.classList.add('disabled');
                    checkoutLink.style.pointerEvents = 'none';
                    checkoutLink.style.opacity = '0.65';
                } else {
                    checkoutLink.classList.remove('disabled');
                    checkoutLink.style.pointerEvents = '';
                    checkoutLink.style.opacity = '';
                }
            }
        };

        if (selectAllCheck) {
            selectAllCheck.addEventListener('change', () => {
                itemCheckboxes.forEach(cb => { cb.checked = selectAllCheck.checked; });
                syncSelection();
            });
        }
        itemCheckboxes.forEach(cb => {
            cb.addEventListener('change', syncSelection);
        });
        syncSelection();

        this.status(root, cart.items.length ? '' : 'Giỏ hàng của bạn đang trống.');
    },
    async wishlist(root) {
        const items = await UTEGear.Wishlist.get();
        if (!UTEGear.Session.get()) return;
        const list = root.querySelector('[data-view-items]'); list.replaceChildren();
        for (const { product } of items) {
            const row = this.node('article', null, 'surface-card p-3 mb-3 d-flex flex-wrap align-items-center gap-3');
            row.append(this.image(product.awsPrimaryImage?.thumbnailUrl || product.primaryImage?.secureUrl, product.name), this.productLink(product), this.node('strong', this.money(product.effectivePrice)));
            const add = this.button('Thêm vào giỏ', async () => {
                await UTEGear.Cart.add({ productId: product.id, variantId: product.defaultVariantId }); this.status(root, 'Đã thêm vào giỏ hàng.');
            }, root);
            add.disabled = !product.inStock;
            row.append(add, this.button('Bỏ yêu thích', async () => {
                await UTEGear.API.delete('/api/wishlist/items/' + UTEGear.Cart.id(product.id)); await this.wishlist(root);
            }, root));
            list.append(row);
        }
        document.querySelectorAll('[data-wishlist-count]').forEach(el => { el.textContent = items.length; });
        this.status(root, items.length ? '' : 'Danh sách yêu thích đang trống.');
    },
    async profile(root) {
        const profile = await UTEGear.Auth.profile();
        if (!UTEGear.Session.get()) return;
        const list = root.querySelector('[data-view-items]'); list.replaceChildren();
        for (const [label, value] of [['Họ tên', profile.fullName], ['Email', profile.email], ['Điện thoại', profile.phone || 'Chưa cung cấp']]) {
            list.append(this.node('dt', label), this.node('dd', value));
        }
        this.status(root, '');
        UTEGear.Account?.bindProfile(root, profile);
    },
    async checkout(root) {
        const [cart, stores] = await Promise.all([UTEGear.Cart.get(), UTEGear.Stores.list()]);
        if (!UTEGear.Session.get()) return;
        const form = root.querySelector('form');
        if (!cart.items.length) { form.hidden = true; this.status(root, 'Giỏ hàng của bạn đang trống.'); return; }

        const hasStorage = typeof sessionStorage !== 'undefined';
        let selectedVariantIds = [];
        if (hasStorage) {
            try {
                selectedVariantIds = JSON.parse(sessionStorage.getItem('utegear_checkout_selected_variants') || '[]');
            } catch (e) { selectedVariantIds = []; }
        }

        const checkoutItems = (Array.isArray(selectedVariantIds) && selectedVariantIds.length > 0)
            ? cart.items.filter(item => selectedVariantIds.includes(Number(item.variantId)))
            : cart.items;

        if (!checkoutItems.length) {
            form.hidden = true;
            this.status(root, 'Chưa có sản phẩm nào được chọn để thanh toán. Vui lòng quay lại giỏ hàng và chọn sản phẩm.', true);
            const backBtn = this.node('a', 'Quay lại giỏ hàng', 'btn btn-outline-primary mt-3');
            backBtn.href = '/cart';
            root.append(backBtn);
            return;
        }

        const checkoutSubtotal = checkoutItems.reduce((acc, item) => acc + Number(item.lineTotal || 0), 0);
        root.querySelector('[data-view-items]').textContent = `${checkoutItems.length} sản phẩm đã chọn · Tạm tính ${this.money(checkoutSubtotal)}`;
        const address = form.elements.namedItem('addressId'), store = form.elements.namedItem('fulfillmentStoreId');
        const fill = (select, data, label) => {
            select.replaceChildren(new Option('Vui lòng chọn', ''));
            data.forEach(item => select.add(new Option(label(item), UTEGear.Cart.id(item.id))));
        };
        const activeStores = stores.filter(item => item.active);
        fill(store, activeStores, item => `CN-${item.id} · ${item.name} — ${item.address}`);
        if (activeStores.length > 0 && !store.value) {
            store.value = String(activeStores[0].id);
        }
        let addresses;
        try { addresses = await UTEGear.API.get('/api/addresses'); }
        catch (error) {
            this.status(root, error.status === 404 ? 'Chưa tải được địa chỉ giao hàng. Vui lòng thử lại sau.' : error.message, true);
            return;
        }
        fill(address, addresses, item => `${item.fullName} — ${[item.street, item.ward, item.province].filter(Boolean).join(', ')}`);
        if (addresses.length > 0 && !address.value) {
            const defaultAddress = addresses.find(item => item.isDefault) || addresses[0];
            address.value = String(defaultAddress.id);
        }
        const newAddressBox = form.querySelector('#checkout-new-address-box') || root.querySelector('#checkout-new-address-box');
        if (!addresses.length && !newAddressBox) {
            this.status(root, 'Cần địa chỉ giao hàng và chi nhánh đang hoạt động trước khi thanh toán.', true); return;
        }
        if (!store.options.length || store.options.length === 1) {
            this.status(root, 'Cần chi nhánh đang hoạt động trước khi thanh toán.', true); return;
        }
        const toggleNewAddressBtn = form.querySelector('#btn-toggle-new-address') || root.querySelector('#btn-toggle-new-address');
        const cancelNewAddressBtn = form.querySelector('#btn-cancel-new-address') || root.querySelector('#btn-cancel-new-address');
        const saveNewAddressBtn = form.querySelector('#btn-save-new-address') || root.querySelector('#btn-save-new-address');

        const showDirectAddress = (show) => {
            if (!newAddressBox) return;
            newAddressBox.hidden = !show;
            if (toggleNewAddressBtn) toggleNewAddressBtn.hidden = show;
            if (cancelNewAddressBtn) cancelNewAddressBtn.hidden = !show || !addresses.length;
        };

        const saveDirectAddress = async () => {
            if (!newAddressBox) return null;
            const fullName = newAddressBox.querySelector('#new-address-name')?.value?.trim();
            const phone = newAddressBox.querySelector('#new-address-phone')?.value?.trim();
            const street = newAddressBox.querySelector('#new-address-street')?.value?.trim();
            const ward = newAddressBox.querySelector('#new-address-ward')?.value?.trim() || null;
            const province = newAddressBox.querySelector('#new-address-province')?.value?.trim();
            if (!fullName || !phone || !street || !province) {
                this.status(root, 'Vui lòng điền đầy đủ họ tên, số điện thoại, số nhà/tên đường và tỉnh/thành phố.', true);
                return null;
            }
            if (!/^(0|\+84)[35789][0-9]{8}$/.test(phone)) {
                this.status(root, 'Số điện thoại không đúng định dạng di động Việt Nam (ví dụ 0901234567).', true);
                return null;
            }
            const saved = await UTEGear.API.post('/api/addresses', { fullName, phone, street, ward, province, label: 'Địa chỉ nhận hàng' });
            addresses.push(saved);
            const addrLabel = `${saved.fullName} — ${[saved.street, saved.ward, saved.province].filter(Boolean).join(', ')}`;
            address.add(new Option(addrLabel, UTEGear.Cart.id(saved.id)));
            address.value = UTEGear.Cart.id(saved.id);
            showDirectAddress(false);
            invalidateQuote();
            this.status(root, 'Đã lưu và chọn địa chỉ giao hàng: ' + addrLabel);
            return saved;
        };

        if (newAddressBox) {
            if (!addresses.length) {
                showDirectAddress(true);
            }
            if (toggleNewAddressBtn) {
                toggleNewAddressBtn.addEventListener('click', () => showDirectAddress(true));
            }
            if (cancelNewAddressBtn) {
                cancelNewAddressBtn.addEventListener('click', () => showDirectAddress(false));
            }
            if (saveNewAddressBtn) {
                saveNewAddressBtn.addEventListener('click', () => this.action(saveNewAddressBtn, async () => {
                    await saveDirectAddress();
                }, root));
            }
        }
        let quote = null, quotedRequest = null, busy = false, revision = 0;
        const quoteButton = form.querySelector('[data-quote]'), placeButton = form.querySelector('[data-place]');
            quoteButton.disabled = false;
        const request = () => ({ ...Object.fromEntries(new FormData(form)), items: checkoutItems.map(item => ({ variantId: item.variantId, quantity: item.quantity })) });
        const branchSummary = root.querySelector('[data-checkout-store-summary]');
        const branchLabel = () => {
            const selected = stores.find(item => Number(item.id) === Number(store.value));
            return selected ? `CN-${selected.id} · ${selected.name}` : null;
        };
        const invalidateQuote = () => {
            revision++; quote = null; quotedRequest = null; placeButton.disabled = true;
            root.querySelector('[data-view-total]').textContent = '—';
            if (branchSummary) branchSummary.textContent = branchLabel()
                ? 'Chi nhánh đã chọn: ' + branchLabel() : 'Chưa chọn chi nhánh xuất hàng.';
            this.status(root, 'Vui lòng tính lại tổng tiền sau khi thay đổi thông tin đặt hàng.');
        };
        if (branchSummary && branchLabel()) {
            branchSummary.textContent = 'Chi nhánh xuất hàng: ' + branchLabel();
        }
        const paymentSelect = form.elements?.namedItem?.('paymentMethod');
        const vnpayHint = form.querySelector?.('#vnpay-sandbox-hint') || root.querySelector?.('#vnpay-sandbox-hint');
        const updatePaymentHint = () => {
            if (vnpayHint && paymentSelect) {
                vnpayHint.hidden = paymentSelect.value !== 'VNPAY';
            }
        };
        if (paymentSelect && vnpayHint) {
            paymentSelect.addEventListener('change', updatePaymentHint);
            updatePaymentHint();
        }
        form.addEventListener('input', invalidateQuote);
        form.addEventListener('change', invalidateQuote);
        const calculateQuote = async (silent = false) => {
            if (newAddressBox && !newAddressBox.hidden && !address.value) {
                const nameVal = newAddressBox.querySelector('#new-address-name')?.value?.trim();
                if (nameVal) {
                    const saved = await saveDirectAddress();
                    if (!saved) return;
                }
            }
            if (!form.reportValidity() || busy) return;
            invalidateQuote();
            busy = true; const current = revision;
            try {
                const payload = request(); const result = await UTEGear.Transactions.quote(payload);
                if (current !== revision) { this.status(root, 'Thông tin đã thay đổi; vui lòng tính lại tổng tiền.'); return; }
                if (Number(result.fulfillmentStore?.id) !== Number(payload.fulfillmentStoreId)) {
                    throw new Error('Chi nhánh báo giá không khớp lựa chọn. Vui lòng tính lại tổng tiền.');
                }
                quote = result; quotedRequest = payload;
                root.querySelector('[data-view-total]').textContent = this.money(result.total);
                if (branchSummary) branchSummary.textContent = `Chi nhánh xuất hàng: CN-${result.fulfillmentStore.id} · ${result.fulfillmentStore.name}`;
                placeButton.disabled = false; this.status(root, 'Chi nhánh đã xác nhận đủ hàng. Vui lòng kiểm tra tổng tiền trước khi đặt hàng.');
            } catch (err) {
                if (!silent) throw err;
            } finally { busy = false; }
        };
        quoteButton.addEventListener('click', () => this.action(quoteButton, () => calculateQuote(false), root));

        if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
            let autoTimer = null;
            const scheduleQuote = () => {
                if (typeof window.clearTimeout === 'function') window.clearTimeout(autoTimer);
                autoTimer = window.setTimeout(() => {
                    if (form.reportValidity?.() && !busy) {
                        calculateQuote(true).catch(() => {});
                    }
                }, 350);
            };
            form.addEventListener('input', scheduleQuote);
            form.addEventListener('change', scheduleQuote);
            if (address.value && store.value && form.reportValidity?.()) {
                window.setTimeout(() => {
                    if (form.reportValidity?.() && !busy && !quote) {
                        calculateQuote(true).catch(() => {});
                    }
                }, 100);
            }
        }
        form.addEventListener('submit', event => {
            event.preventDefault();
            this.action(placeButton, async () => {
                if (busy || !quote || !quotedRequest || !form.reportValidity()) return;
                if (Number(store.value) !== Number(quotedRequest.fulfillmentStoreId)) { invalidateQuote(); return; }
                busy = true;
                try {
                    const order = await UTEGear.Transactions.place(quotedRequest, quote);
                    if (hasStorage) {
                        sessionStorage.removeItem('utegear_checkout_selected_variants');
                    }
                    form.hidden = true;
                    try {
                        const updatedCart = await UTEGear.Cart.get();
                        UTEGear.Cart.badges(updatedCart);
                    } catch (e) {
                        UTEGear.Cart.badges({ itemCount: 0 });
                    }
                    if (order.paymentUrl) {
                        this.status(root, 'Đã đặt đơn ' + order.orderCode + ' · Đang chuyển hướng VNPay Sandbox... (Thẻ NCB: 9704198526191432198 · OTP: 123456)');
                        const vnpayBtn = this.node('a', 'Thanh toán VNPay ngay', 'btn btn-primary mt-3 me-2');
                        vnpayBtn.href = order.paymentUrl; root.append(vnpayBtn);
                        setTimeout(() => { window.location.href = order.paymentUrl; }, 1200);
                    } else {
                        this.status(root, 'Đã đặt đơn ' + order.orderCode + ' · ' + branchLabel() + '.');
                    }
                    const link = this.node('a', 'Xem đơn hàng', 'btn btn-outline-primary mt-3');
                    link.href = '/orders?focus=' + UTEGear.Cart.id(order.id); root.append(link);
                } catch (error) { quote = null; placeButton.disabled = true; throw error; }
                finally { busy = false; }
            }, root).finally(() => { if (!quote) placeButton.disabled = true; });
        });
        if (newAddressBox && !addresses.length) {
            this.status(root, 'Vui lòng nhập địa chỉ nhận hàng để tiếp tục.');
        } else {
            this.status(root, '');
        }
    },
    visible(element, visible) {
        element.hidden = !visible;
        if (visible) element.style?.removeProperty('display');
        else element.style?.setProperty('display', 'none', 'important');
    },
    session() {
        const session = UTEGear.Session.get();
        const authenticated = !!session;
        const admin = session?.user?.roles?.includes('ADMIN') === true;
        document.querySelectorAll('[data-customer-view] a[href="/login"]').forEach(link => { link.hidden = !!session; });
        document.querySelectorAll('[data-session-guest]').forEach(element => this.visible(element, !authenticated));
        document.querySelectorAll('[data-session-authenticated]').forEach(element => this.visible(element, authenticated));
        document.querySelectorAll('[data-admin-link]').forEach(link => this.visible(link, admin));
        document.querySelectorAll('[data-support-link]').forEach(link => this.visible(link,
            admin || session?.user?.roles?.includes('EMPLOYEE') === true));
        document.querySelectorAll('[data-session-name]').forEach(element => {
            element.textContent = session?.user?.fullName || 'Tài khoản';
        });
        document.querySelectorAll('[data-session-email]').forEach(element => {
            element.textContent = session?.user?.email || '';
        });
        const controls = document.querySelector('[data-session-controls]');
        if (controls) {
            controls.hidden = !session;
            const name = controls.querySelector('[data-session-name]');
            if (name) name.textContent = session?.user?.fullName || 'Tài khoản';
        }
        document.querySelectorAll('[data-session-login]').forEach(link => {
            link.href = session ? '/profile' : '/login';
            link.setAttribute('aria-label', session ? 'Trang cá nhân' : 'Đăng nhập tài khoản');
            const label = link.querySelector('[data-session-label]');
            if (label) label.textContent = session ? 'Xin chào' : 'Tài khoản';
            const title = link.querySelector('.header-action-title');
            if (title) title.textContent = session?.user?.fullName || 'Đăng nhập';
        });
    },
    adminAccess() {
        const page = document.body;
        if (!page?.matches?.('[data-admin-session-guard]')) return true;
        const session = UTEGear.Session.get();
        const target = location.pathname + location.search;
        if (!session) {
            location.replace('/login?redirect=' + encodeURIComponent(target));
            return false;
        }
        const employeeSupport = location.pathname === '/admin/support';
        if (!session.user?.roles?.includes('ADMIN') && !(employeeSupport && session.user?.roles?.includes('EMPLOYEE'))) {
            location.replace('/?adminAccess=denied');
            return false;
        }
        page.hidden = false;
        page.removeAttribute('aria-busy');
        return true;
    },
    init() {
        if (!this.adminAccess()) return;
        document.querySelectorAll('header a[href="/login"], .topbar a[href="/login"], .mobile-nav-offcanvas a[href="/login"]').forEach(link => { link.dataset.sessionLogin = ''; });
        this.session();
        window.addEventListener('utegear:logout', () => {
            this.session();
            document.querySelectorAll('[data-customer-view]').forEach(root => {
                root.querySelector('[data-view-items]')?.replaceChildren();
                root.querySelector('form')?.setAttribute('hidden', '');
                const management = root.querySelector('[data-profile-management]'); if (management) management.hidden = true;
                root.querySelector('[data-address-items]')?.replaceChildren();
                this.status(root, 'Vui lòng đăng nhập để xem thông tin.');
            });
        });
        document.querySelector('[data-session-logout]')?.addEventListener('click', async () => {
            try { await UTEGear.Auth.logout(); } finally { location.href = '/login'; }
        });
        document.querySelectorAll('[data-customer-view]').forEach(root => {
            if (!UTEGear.Session.get()) { this.status(root, 'Vui lòng đăng nhập để xem thông tin.'); return; }
            root.setAttribute('aria-busy', 'true');
            this[root.dataset.customerView](root).catch(error => this.status(root, error.message, true));
        });
        const detail = document.querySelector('[data-page="product-detail"]');
        if (detail) {
            const select = detail.querySelector('[data-detail-variant]');
            const add = detail.querySelector('[data-detail-add]');
            const buy = detail.querySelector('[data-detail-buy-now]');
            const quantity = detail.querySelector('#quantity');
            const retry = detail.querySelector('[data-stock-retry]');
            detail.syncPurchaseButtons = () => {
                const stock = Number(select.selectedOptions[0]?.dataset.stock || 0);
                const value = Number(quantity.value);
                const disabled = detail.dataset.stockReady !== 'true' || !!detail.dataset.purchaseBusy
                    || !Number.isInteger(value) || value < 1 || value > stock;
                add.disabled = disabled;
                if (buy) buy.disabled = disabled;
                if (stock > 0) quantity.max = String(stock);
                else quantity.removeAttribute('max');
            };
            quantity.addEventListener('input', detail.syncPurchaseButtons);
            buy?.addEventListener('click', () => this.buyNow(detail));
            let generation = 0;
            const update = async () => {
                const current = ++generation, option = select.selectedOptions[0];
                if (!option) return;
                add.dataset.variantId = option.value;
                const sku = detail.querySelector('[data-detail-sku]');
                if (sku) sku.textContent = option.dataset.sku || '—';
                detail.dataset.stockReady = 'false';
                detail.syncPurchaseButtons();
                if (retry) retry.hidden = true;
                detail.querySelector('[data-variant-price]').textContent = this.money(option.dataset.price);
                detail.querySelector('[data-variant-stock]').textContent = 'Đang kiểm tra tồn kho…';
                const host = detail.querySelector('[data-product-availability]'); host.textContent = 'Đang tải tồn kho…';
                try {
                    const data = await UTEGear.API.get('/api/products/' + UTEGear.Cart.id(detail.dataset.productId) + '/availability', { public: true });
                    if (current !== generation) return;
                    if (data.variants) {
                        for (const opt of select.options) {
                            const v = data.variants.find(item => Number(item.variantId) === Number(opt.value));
                            if (v) {
                                opt.dataset.stock = String(v.totalStock || 0);
                                const baseLabel = opt.textContent.split(' — ')[0].trim();
                                opt.textContent = `${baseLabel} — ${v.totalStock > 0 ? `Còn ${v.totalStock} sản phẩm` : 'Hết hàng'}`;
                            }
                        }
                    }
                    const variant = data.variants?.find(item => Number(item.variantId) === Number(option.value));
                    option.dataset.stock = String(variant?.totalStock || 0);
                    detail.dataset.stockReady = 'true';
                    detail.querySelector('[data-variant-stock]').textContent = Number(option.dataset.stock) > 0
                        ? 'Còn ' + option.dataset.stock + ' sản phẩm' : 'Hết hàng';
                    detail.syncPurchaseButtons();
                    host.replaceChildren();
                    for (const store of variant?.availableStores || []) {
                        if (store.active) host.append(this.node('p', `${store.storeName}: ${store.quantity} sản phẩm`));
                    }
                    if (!host.childNodes.length) host.textContent = 'Chưa có hàng tại cửa hàng đang hoạt động.';
                } catch (error) {
                    if (current !== generation) return;
                    detail.dataset.stockReady = 'false';
                    detail.syncPurchaseButtons();
                    detail.querySelector('[data-variant-stock]').textContent = 'Chưa kiểm tra được tồn kho';
                    host.textContent = 'Không tải được tồn kho. Vui lòng thử lại.';
                    if (retry) retry.hidden = false;
                }
            };
            retry?.addEventListener('click', update);
            select.addEventListener('change', update); update();
            detail.querySelectorAll('[data-gallery-url]').forEach(button => button.addEventListener('click', () => {
                const url = this.image(button.dataset.galleryUrl, '').src;
                detail.querySelector('#mainProductImage').src = url;
            }));
        }
    }
};
document.addEventListener('DOMContentLoaded', () => UTEGear.Views.init());
