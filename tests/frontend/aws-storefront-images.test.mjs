import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const productCardHtml = fs.readFileSync(new URL('../../src/main/resources/templates/fragments/product-card.html', import.meta.url), 'utf8');
const productDetailHtml = fs.readFileSync(new URL('../../src/main/resources/templates/product-detail.html', import.meta.url), 'utf8');
const mainJs = fs.readFileSync(new URL('../../src/main/resources/static/js/main.js', import.meta.url), 'utf8');
const autocompleteJs = fs.readFileSync(new URL('../../src/main/resources/static/js/components/autocomplete.js', import.meta.url), 'utf8');
const utilsJs = fs.readFileSync(new URL('../../src/main/resources/static/js/core/utils.js', import.meta.url), 'utf8');
const viewsJs = fs.readFileSync(new URL('../../src/main/resources/static/js/domain/views.js', import.meta.url), 'utf8');

test('product-card template prioritizes AWS thumbnailUrl and falls back to Cloudinary and placeholder', () => {
    assert.match(
        productCardHtml,
        /p\.awsPrimaryImage != null and p\.awsPrimaryImage\.thumbnailUrl != null \? p\.awsPrimaryImage\.thumbnailUrl : \(p\.primaryImage != null \? p\.primaryImage\.secureUrl : '\/images\/placeholder\.svg'\)/
    );
});

test('product-detail template uses AWS detailUrl for main image and thumbnailUrl -> detailUrl for gallery button while keeping Cloudinary images', () => {
    assert.match(
        productDetailHtml,
        /id="mainProductImage"[\s\S]*product\.awsPrimaryImage != null and product\.awsPrimaryImage\.detailUrl != null \? product\.awsPrimaryImage\.detailUrl : fallbackUrl/
    );
    assert.match(
        productDetailHtml,
        /data-aws-gallery-thumb[\s\S]*th:src="\$\{product\.awsPrimaryImage\.thumbnailUrl\}"/
    );
    assert.match(
        productDetailHtml,
        /th:data-gallery-url="\$\{product\.awsPrimaryImage\.detailUrl\}"/
    );
    assert.match(
        productDetailHtml,
        /th:each="image : \$\{product\.images\}"/
    );
});

test('quick view modal prefers AWS detailUrl with Cloudinary fallback', () => {
    assert.match(
        mainJs,
        /product\.awsPrimaryImage\?\.detailUrl \|\| product\.awsPrimaryImage\?\.thumbnailUrl \|\| product\.images\?\.find\(image => image\.primary\)\?\.secureUrl/
    );
});

test('autocomplete renders AWS thumbnailUrl when present and falls back to Cloudinary when absent', () => {
    const context = vm.createContext({
        URL,
        location: new URL('https://utegear.test/'),
        document: {
            addEventListener() {},
            createElement() {
                let text = '';
                return {
                    set textContent(v) { text = String(v); },
                    get innerHTML() {
                        return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
                    }
                };
            }
        },
        UTEGear: {
            Cart: { id: v => Number(v) }
        }
    });
    context.window = context;
    vm.runInContext(utilsJs, context, { filename: 'utils.js' });
    vm.runInContext(autocompleteJs, context, { filename: 'autocomplete.js' });

    const dropdown = {
        innerHTML: '',
        classList: { added: [], add(cls) { this.added.push(cls); } }
    };
    const products = [
        {
            id: 102,
            name: 'Logitech G102 AWS',
            effectivePrice: 450000,
            brand: { name: 'Logitech' },
            primaryImage: { secureUrl: 'https://res.cloudinary.com/demo/image/upload/old.jpg' },
            awsPrimaryImage: {
                jobId: '11111111-1111-4111-8111-111111111111',
                thumbnailUrl: '/api/products/102/aws-images/11111111-1111-4111-8111-111111111111/thumbnail',
                detailUrl: '/api/products/102/aws-images/11111111-1111-4111-8111-111111111111/detail'
            }
        },
        {
            id: 105,
            name: 'Legacy Keyboard',
            effectivePrice: 1200000,
            brand: { name: 'AULA' },
            primaryImage: { secureUrl: 'https://res.cloudinary.com/demo/image/upload/legacy.jpg' },
            awsPrimaryImage: null
        }
    ];

    context.UTEGear.Autocomplete.render(dropdown, products, 'logi');
    assert.match(dropdown.innerHTML, /https:\/\/utegear\.test\/api\/products\/102\/aws-images\/11111111-1111-4111-8111-111111111111\/thumbnail/);
    assert.doesNotMatch(dropdown.innerHTML, /old\.jpg/);
    assert.match(dropdown.innerHTML, /https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/legacy\.jpg/);
});

test('wishlist and product-detail gallery switching support AWS thumbnail/detail URLs and Cloudinary fallback', async () => {
    const createdImages = [];
    const makeNode = (tag) => {
        const listeners = new Map();
        const node = {
            tagName: tag.toUpperCase(),
            textContent: '',
            className: '',
            src: '',
            href: '',
            dataset: {},
            children: [],
            append(...items) { this.children.push(...items); },
            replaceChildren(...items) { this.children = [...items]; },
            setAttribute() {},
            addEventListener(type, fn) { listeners.set(type, fn); },
            trigger(type) { listeners.get(type)?.(); }
        };
        if (tag === 'img') createdImages.push(node);
        return node;
    };

    const wishlistList = makeNode('div');
    const wishlistRoot = {
        querySelector: sel => sel === '[data-view-items]' ? wishlistList : null,
        setAttribute() {}
    };

    const context = vm.createContext({
        URL,
        location: new URL('https://utegear.test/products/102'),
        document: {
            addEventListener() {},
            createElement: makeNode,
            querySelector: () => null,
            querySelectorAll: () => []
        },
        UTEGear: {
            Session: { get: () => ({ accessToken: 'tok' }) },
            Cart: { id: v => Number(v), add: async () => {} },
            Wishlist: {
                get: async () => [
                    {
                        product: {
                            id: 102,
                            name: 'AWS Mouse',
                            effectivePrice: 450000,
                            inStock: true,
                            defaultVariantId: 1001,
                            primaryImage: { secureUrl: 'https://res.cloudinary.com/demo/image/upload/old.jpg' },
                            awsPrimaryImage: {
                                jobId: '22222222-2222-4222-8222-222222222222',
                                thumbnailUrl: '/api/products/102/aws-images/22222222-2222-4222-8222-222222222222/thumbnail',
                                detailUrl: '/api/products/102/aws-images/22222222-2222-4222-8222-222222222222/detail'
                            }
                        }
                    },
                    {
                        product: {
                            id: 105,
                            name: 'Cloudinary Mouse',
                            effectivePrice: 390000,
                            inStock: true,
                            defaultVariantId: 1002,
                            primaryImage: { secureUrl: 'https://res.cloudinary.com/demo/image/upload/cloud.jpg' },
                            awsPrimaryImage: null
                        }
                    }
                ]
            },
            API: { delete: async () => {} },
            Utils: { formatPrice: n => `${n} ₫` }
        }
    });
    context.window = context;
    vm.runInContext(viewsJs, context, { filename: 'views.js' });

    await context.UTEGear.Views.wishlist(wishlistRoot);
    assert.equal(createdImages[0].src, 'https://utegear.test/api/products/102/aws-images/22222222-2222-4222-8222-222222222222/thumbnail');
    assert.equal(createdImages[1].src, 'https://res.cloudinary.com/demo/image/upload/cloud.jpg');

    // Verify detail gallery image helper resolves relative AWS detail URL to same-origin absolute URL
    const resolvedDetail = context.UTEGear.Views.image('/api/products/102/aws-images/22222222-2222-4222-8222-222222222222/detail', 'AWS Mouse');
    assert.equal(resolvedDetail.src, 'https://utegear.test/api/products/102/aws-images/22222222-2222-4222-8222-222222222222/detail');
});
