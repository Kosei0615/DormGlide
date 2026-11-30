const HomePage = ({ products, productsLoading = false, onProductClick, onNavigate, currentUser, onShowAuth, initialCategory = '', mode = 'goods', onSwitchMode }) => {
    const [searchTerm, setSearchTerm] = React.useState('');
    const [filters, setFilters] = React.useState({
        category: '',
        priceRange: {},
        condition: ''
    });
    const [searchFilterVersion, setSearchFilterVersion] = React.useState(0);

    const CATEGORY_ICON_MAP = React.useMemo(() => ({
        'Electronics': '💻',
        'Textbooks': '📚',
        'Furniture': '🛋️',
        'Clothing': '👕',
        'Sports': '🏀',
        'Kitchen': '🍳',
        'Dorm Decor': '🪴',
        'Other': '📦'
    }), []);

    const normalizedUserCampus = React.useMemo(() => (
        (currentUser?.campusLocation || currentUser?.university || '').trim().toLowerCase()
    ), [currentUser]);

    const determineNearby = React.useCallback((product) => {
        if (!normalizedUserCampus) return false;
        const location = (product.location || '').toLowerCase();
        const sellerCampus = (product.sellerCampus || '').toLowerCase();

        const normalizedLocation = location.replace(' campus', '').trim();
        const normalizedSeller = sellerCampus.replace(' campus', '').trim();

        return (
            normalizedLocation && (
                normalizedUserCampus.includes(normalizedLocation) ||
                normalizedLocation.includes(normalizedUserCampus)
            )
        ) || (
            normalizedSeller && (
                normalizedUserCampus.includes(normalizedSeller) ||
                normalizedSeller.includes(normalizedUserCampus)
            )
        );
    }, [normalizedUserCampus]);

    const decoratedProducts = React.useMemo(() => {
        if (!Array.isArray(products)) return [];
        // Goods storefront only — services live in Glyde browse.
        return products.filter((product) => String(product?.listingType || 'goods') !== 'service').map((product) => {
            const base = {
                ...product,
                isDemo: Boolean(product.isDemo),
                sellerCampus: product.sellerCampus || product.location || ''
            };
            return {
                ...base,
                isNearby: determineNearby(base)
            };
        });
    }, [products, determineNearby]);

    const categoryMeta = React.useMemo(() => {
        const uniqueProductCategories = Array.from(
            new Set(decoratedProducts.map((product) => product?.category).filter(Boolean))
        );

        if (uniqueProductCategories.length > 0) {
            return uniqueProductCategories.map((name) => ({
                name,
                icon: CATEGORY_ICON_MAP[name] || CATEGORY_ICON_MAP['Other']
            }));
        }

        if (typeof getCategories === 'function') {
            return getCategories().map((category) => ({
                name: category.name,
                icon: category.icon || CATEGORY_ICON_MAP['Other']
            }));
        }

        return [];
    }, [decoratedProducts, CATEGORY_ICON_MAP]);

    const quickCategories = React.useMemo(() => {
        const baseline = ['Electronics', 'Furniture', 'Textbooks', 'Clothing', 'Kitchen', 'Other'];
        return baseline.map((name) => ({ name, icon: CATEGORY_ICON_MAP[name] || '📦' }));
    }, [CATEGORY_ICON_MAP]);

    const filteredProducts = React.useMemo(() => {
        let results = [...decoratedProducts];
        const normalizedSearch = searchTerm.trim().toLowerCase();

        // Sold listings stay visible (social proof for a young market) but are
        // sorted to the end and can't be bought — the card and detail page handle that.
        const isSoldListing = (product) => String(product.status || '').toLowerCase() === 'sold' || Boolean(product?.soldAt);
        results = results.filter((product) => {
            const statusRaw = String(product.status || 'available').toLowerCase();
            const status = statusRaw === 'active' ? 'available' : statusRaw;
            return status === 'available' || status === 'pending' || status === 'sold';
        });
        // Cap sold listings to the 6 most recent so they never crowd out live stock.
        const recentSoldIds = new Set(
            results.filter(isSoldListing)
                .sort((a, b) => new Date(b.soldAt || b.createdAt || 0) - new Date(a.soldAt || a.createdAt || 0))
                .slice(0, 6)
                .map((product) => product.id)
        );
        results = results.filter((product) => !isSoldListing(product) || recentSoldIds.has(product.id));

        if (normalizedSearch) {
            results = results.filter((product) => {
                const candidateFields = [
                    product.title,
                    product.description,
                    product.category,
                    product.condition,
                    product.location,
                    product.sellerName
                ].filter(Boolean);

                return candidateFields.some((field) => String(field).toLowerCase().includes(normalizedSearch));
            });
        }

        if (filters.category) {
            const categoryLower = filters.category.trim().toLowerCase();
            results = results.filter((product) => {
                const productCategory = (product.category || '').trim().toLowerCase();
                return productCategory === categoryLower;
            });
        }

        if (filters.priceRange && (filters.priceRange.min || filters.priceRange.max)) {
            const min = filters.priceRange.min ? parseFloat(filters.priceRange.min) : 0;
            const max = filters.priceRange.max ? parseFloat(filters.priceRange.max) : Number.POSITIVE_INFINITY;
            results = results.filter((product) => {
                const price = typeof product.price === 'number' ? product.price : parseFloat(product.price || 0);
                return price >= min && price <= max;
            });
        }

        if (filters.condition) {
            results = results.filter((product) => (product.condition || '').toLowerCase() === filters.condition.toLowerCase());
        }

        if (filters.availability) {
            const isReserve = (product) => {
                if (!product.availableFrom) return false;
                const date = new Date(`${product.availableFrom}T00:00:00`);
                return !Number.isNaN(date.getTime()) && date > new Date();
            };
            results = filters.availability === 'reserve'
                ? results.filter(isReserve)
                : results.filter((product) => !isReserve(product));
        }

        return results;
    }, [decoratedProducts, searchTerm, filters]);

    const sortedProducts = React.useMemo(() => {
        const isSoldListing = (product) => String(product.status || '').toLowerCase() === 'sold' || Boolean(product?.soldAt);
        return [...filteredProducts].sort((a, b) => {
            if (isSoldListing(a) !== isSoldListing(b)) {
                return isSoldListing(a) ? 1 : -1;
            }
            if (a.isNearby !== b.isNearby) {
                return a.isNearby ? -1 : 1;
            }
            if (Boolean(a.isDemo) !== Boolean(b.isDemo)) {
                return a.isDemo ? 1 : -1;
            }
            const aDate = new Date(a.createdAt || 0).getTime();
            const bDate = new Date(b.createdAt || 0).getTime();
            return bDate - aDate;
        });
    }, [filteredProducts]);

    const nearbyProducts = React.useMemo(() => (
        sortedProducts.filter((product) => product.isNearby && !product.isDemo)
    ), [sortedProducts]);

    const studentCount = React.useMemo(() => (
        sortedProducts.filter((product) => !product.isDemo
            && String(product.status || '').toLowerCase() !== 'sold' && !product?.soldAt).length
    ), [sortedProducts]);

    const demoCount = Math.max(sortedProducts.length - studentCount, 0);
    const soldCount = React.useMemo(() => (
        sortedProducts.filter((product) => String(product.status || '').toLowerCase() === 'sold' || Boolean(product?.soldAt)).length
    ), [sortedProducts]);

    const handleSearch = (term) => {
        setSearchTerm(term);
        if (term && term.trim().length >= 3) {
            window.DormGlideStorage?.addToSearchHistory?.(term.trim());
        }
    };

    const handleCategoryClick = (categoryName) => {
        setSearchTerm('');
        setFilters((prev) => ({
            ...prev,
            category: prev.category === categoryName ? '' : categoryName
        }));
    };

    React.useEffect(() => {
        const nextCategory = String(initialCategory || '').trim();
        if (!nextCategory) return;
        setSearchTerm('');
        setFilters((prev) => ({
            ...prev,
            category: nextCategory
        }));
    }, [initialCategory]);

    const hasRevealedOnceRef = React.useRef(false);

    React.useEffect(() => {
        const sections = document.querySelectorAll('.reveal-on-scroll');

        // After a storefront switch the goods sections remount. Show them
        // immediately (no scroll animation) — the animation is a first-visit
        // flourish, not worth a blank page on switch-back.
        if (hasRevealedOnceRef.current) {
            sections.forEach((section) => section.classList.add('is-visible'));
            return undefined;
        }
        hasRevealedOnceRef.current = true;

        if (!('IntersectionObserver' in window)) {
            sections.forEach((section) => section.classList.add('is-visible'));
            return undefined;
        }

        const observer = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) {
                    entry.target.classList.add('is-visible');
                }
            });
        }, { threshold: 0.12 });

        sections.forEach((section) => observer.observe(section));
        return () => observer.disconnect();
    }, [mode]);

    const handleStartSelling = () => {
        if (currentUser) {
            onNavigate('sell');
        } else if (onShowAuth) {
            onShowAuth();
        } else {
            onNavigate('profile');
        }
    };

    const handleFilter = (nextFilters = {}) => {
        setFilters((prev) => ({
            category: nextFilters.category !== undefined ? nextFilters.category : prev.category,
            priceRange: nextFilters.hasOwnProperty('priceRange') ? nextFilters.priceRange : prev.priceRange,
            condition: nextFilters.condition !== undefined ? nextFilters.condition : prev.condition
        }));
    };

    const clearAllFilters = () => {
        setSearchTerm('');
        setFilters({ category: '', priceRange: {}, condition: '' });
        setSearchFilterVersion((prev) => prev + 1);
    };

    const hasActiveFilters = Boolean(
        searchTerm.trim() ||
        filters.category ||
        filters.condition ||
        filters.availability ||
        (filters.priceRange && (filters.priceRange.min || filters.priceRange.max))
    );

    // Featured shows only what can still be bought; sold items live in the main grid.
    const featuredProducts = decoratedProducts
        .filter((product) => String(product.status || '').toLowerCase() !== 'sold' && !product?.soldAt)
        .slice(0, 6);
    const showFeaturedSection = featuredProducts.length > 0 && !hasActiveFilters;

    const pickedForYouProducts = React.useMemo(() => {
        if (!currentUser?.id || !window.DormGlidePersonalization?.getMostViewedCategories) return [];

        const mostViewedCategories = window.DormGlidePersonalization.getMostViewedCategories({
            userId: currentUser.id,
            limit: 2
        });

        if (!Array.isArray(mostViewedCategories) || mostViewedCategories.length === 0) return [];

        return sortedProducts
            .filter((product) => mostViewedCategories.includes(product.category))
            .slice(0, 6);
    }, [currentUser?.id, sortedProducts]);

    const recentlyViewedProducts = React.useMemo(() => {
        if (!currentUser?.id || !window.DormGlidePersonalization?.getRecentlyViewedListingIds) return [];

        const recentIds = window.DormGlidePersonalization.getRecentlyViewedListingIds({
            userId: currentUser.id,
            limit: 6
        });

        if (!Array.isArray(recentIds) || recentIds.length === 0) return [];

        const lookup = new Map(decoratedProducts.map((product) => [product.id, product]));
        return recentIds.map((id) => lookup.get(id)).filter(Boolean);
    }, [currentUser?.id, decoratedProducts]);

    // DormGlide | Glyde storefront switch (top of Browse, all screen sizes).
    const modeSwitch = React.createElement('div', { className: 'mode-switch', role: 'tablist', 'aria-label': 'Marketplace mode' },
        React.createElement('button', {
            className: `mode-switch-btn ${mode !== 'glyde' ? 'active' : ''}`,
            role: 'tab',
            'aria-selected': mode !== 'glyde',
            onClick: () => onSwitchMode && onSwitchMode('goods')
        }, '🏠 Dorm', React.createElement('small', null, 'stuff')),
        React.createElement('button', {
            className: `mode-switch-btn mode-switch-glyde ${mode === 'glyde' ? 'active' : ''}`,
            role: 'tab',
            'aria-selected': mode === 'glyde',
            onClick: () => onSwitchMode && onSwitchMode('glyde')
        }, '✨ Glyde', React.createElement('small', null, 'skills'))
    );

    if (mode === 'glyde' && window.DormGlideGlydeBrowse) {
        return React.createElement('div', { className: 'home-page glyde-home' },
            modeSwitch,
            window.DormGlidePartnerPromo && React.createElement(window.DormGlidePartnerPromo, { currentUser }),
            React.createElement(window.DormGlideGlydeBrowse, {
                products,
                productsLoading,
                currentUser,
                onProductClick,
                onNavigate,
                onShowAuth
            })
        );
    }

    return React.createElement('div', { className: 'home-page' },
        modeSwitch,
        window.DormGlidePartnerPromo && React.createElement(window.DormGlidePartnerPromo, { currentUser }),

        // Hero Section
        React.createElement('section', { className: 'hero-section reveal-on-scroll' },
            React.createElement('div', { className: 'hero-content' },
                React.createElement('h1', null, 'Buy & sell on campus. Free.'),
                React.createElement('p', null, 'The marketplace exclusively for Denison students.'),
                React.createElement('div', { className: 'hero-stats' },
                    React.createElement('div', { className: 'stat' },
                        React.createElement('span', { className: 'hero-glyph', 'aria-hidden': 'true' }, '🧑‍🎓'),
                        React.createElement('span', null, 'Trusted by Students')
                    ),
                    // Hide the item-count chip while the market is empty —
                    // "0 Items" undermines the pitch right below it.
                    decoratedProducts.length > 0 && React.createElement('div', { className: 'stat' },
                        React.createElement('span', { className: 'hero-glyph', 'aria-hidden': 'true' }, '📦'),
                        React.createElement('span', null, `${decoratedProducts.length} Items`)
                    ),
                    React.createElement('div', { className: 'stat' },
                        React.createElement('span', { className: 'hero-glyph', 'aria-hidden': 'true' }, '🤝'),
                        React.createElement('span', null, 'Safer Meetup Flow')
                    )
                ),
                React.createElement('div', { className: 'hero-actions' },
                    React.createElement('button', {
                        className: 'cta-button cta-primary',
                        onClick: handleStartSelling
                    },
                        React.createElement('span', { className: 'ui-glyph', 'aria-hidden': 'true' }, '＋'),
                        decoratedProducts.length === 0 ? 'Be the First to Sell!' : 'Start Selling'
                    ),
                    React.createElement('button', {
                        className: 'cta-button cta-secondary',
                        onClick: () => onNavigate('home')
                    },
                        React.createElement('span', { className: 'ui-glyph', 'aria-hidden': 'true' }, '🛍️'),
                        'Browse Items'
                    )
                ),
                React.createElement('button', {
                    className: 'hero-deals-link',
                    onClick: () => onNavigate('how-it-works')
                }, 'How do deals & payment work? →')
            )
        ),

        // Quick Categories
        React.createElement('section', { className: 'quick-categories reveal-on-scroll' },
            React.createElement('h2', null, 'Shop by Category'),
            React.createElement('div', { className: 'category-grid' },
                quickCategories.map((category) =>
                    React.createElement('div', {
                        key: category.name,
                        className: `category-card ${filters.category === category.name ? 'active' : ''}`,
                        onClick: () => handleCategoryClick(category.name)
                    },
                        React.createElement('span', { className: 'category-glyph', 'aria-hidden': 'true' }, category.icon || CATEGORY_ICON_MAP['Other']),
                        React.createElement('span', null, category.name)
                    )
                )
            )
        ),

        // Search and Filter
        React.createElement('section', { className: 'search-section reveal-on-scroll' },
            React.createElement(SearchFilter, {
                key: searchFilterVersion,
                onSearch: handleSearch,
                onFilter: handleFilter,
                categories: categoryMeta.map((category) => category.name),
                activeCategory: filters.category,
                searchValue: searchTerm
            }),
            
            // Clear filters button (show when there are active filters)
            hasActiveFilters &&
            React.createElement('div', { className: 'clear-filters-container', style: { marginTop: '1rem' } },
                React.createElement('button', {
                    className: 'clear-filters-btn',
                    onClick: clearAllFilters
                },
                    React.createElement('span', { className: 'ui-glyph', 'aria-hidden': 'true' }, '✕'),
                    ' Clear all filters'
                )
            )
        ),

        currentUser && pickedForYouProducts.length > 0 && React.createElement('section', { className: 'featured-section personalization-section' },
            React.createElement('div', { className: 'section-header featured-header' },
                React.createElement('h2', null, 'Picked for You'),
                React.createElement('span', { className: 'featured-hint' }, 'Based on categories you browse most')
            ),
            React.createElement('div', { className: 'featured-grid' },
                pickedForYouProducts.map(product =>
                    React.createElement(ProductCard, {
                        key: `picked-${product.id}`,
                        product: product,
                        currentUser,
                        onProductClick: onProductClick
                    })
                )
            )
        ),

        // All Products
        React.createElement('section', { className: 'products-section reveal-on-scroll' },
            React.createElement('div', { className: 'section-header' },
                React.createElement('h2', null, hasActiveFilters ? 'Search Results' : 'All Items'),
                React.createElement('span', { className: 'product-count' }, 
                    `${sortedProducts.length - soldCount} item${sortedProducts.length - soldCount !== 1 ? 's' : ''} found${soldCount > 0 ? ` · ${soldCount} sold` : ''}`
                )
            ),
            (productsLoading && decoratedProducts.length === 0) ?
                React.createElement('div', { className: 'empty-marketplace listings-loading', 'aria-live': 'polite' },
                    React.createElement('div', { className: 'empty-content' },
                        React.createElement('span', { className: 'listings-spinner', 'aria-hidden': 'true' }),
                        React.createElement('p', null, 'Loading listings…')
                    )
                )
            : decoratedProducts.length === 0 ? 
                // Empty marketplace - encourage first listings
                React.createElement('div', { className: 'empty-marketplace' },
                    React.createElement('div', { className: 'empty-content' },
                        React.createElement('span', { className: 'empty-icon', 'aria-hidden': 'true' }, '🛍️'),
                        React.createElement('h3', null, 'Be the First to Start Trading!'),
                        React.createElement('p', null, 'Your college marketplace is ready and waiting. List your first item and help build a thriving student community.'),
                        React.createElement('div', { className: 'empty-actions' },
                            React.createElement('button', {
                                className: 'btn btn-primary btn-large',
                                onClick: handleStartSelling
                            },
                                React.createElement('span', { className: 'ui-glyph', 'aria-hidden': 'true' }, '＋'),
                                'List Your First Item'
                            ),
                            React.createElement('button', {
                                className: 'btn btn-outline btn-large',
                                onClick: () => onNavigate('profile')
                            },
                                React.createElement('span', { className: 'ui-glyph', 'aria-hidden': 'true' }, '👤'),
                                'Set Up Profile'
                            )
                        ),
                        React.createElement('div', { className: 'getting-started-tips' },
                            React.createElement('h4', null, 'Getting Started Tips:'),
                            React.createElement('ul', null,
                                React.createElement('li', null, '📱 Take clear photos of your items'),
                                React.createElement('li', null, '💰 Price competitively for quick sales'),
                                React.createElement('li', null, '📝 Write detailed, honest descriptions'),
                                React.createElement('li', null, '🏫 Meet safely on campus in public areas'),
                                React.createElement('li', null, '🤝 Build trust with good communication')
                            )
                        )
                    )
                ) :
                React.createElement(ProductGrid, {
                    products: sortedProducts,
                    onProductClick: onProductClick,
                    searchTerm: searchTerm,
                    currentUser
                })
        ),

        // Featured Products (shown when no active filters/search)
        showFeaturedSection && React.createElement('section', { className: 'featured-section reveal-on-scroll' },
            React.createElement('div', { className: 'section-header featured-header' },
                React.createElement('h2', null, 'Featured Items'),
                React.createElement('span', { className: 'featured-hint' }, 'Curated picks to explore')
            ),
            React.createElement('div', { className: 'featured-grid' },
                featuredProducts.map(product =>
                    React.createElement(ProductCard, {
                        key: product.id,
                        product: product,
                        currentUser,
                        onProductClick: onProductClick
                    })
                )
            )
        ),

        currentUser && recentlyViewedProducts.length > 0 && React.createElement('section', { className: 'featured-section personalization-section recently-viewed-section reveal-on-scroll' },
            React.createElement('div', { className: 'section-header featured-header' },
                React.createElement('h2', null, 'Recently Viewed'),
                React.createElement('span', { className: 'featured-hint' }, 'Your last 6 viewed listings')
            ),
            React.createElement('div', { className: 'featured-grid' },
                recentlyViewedProducts.map(product =>
                    React.createElement(ProductCard, {
                        key: `recent-${product.id}`,
                        product: product,
                        currentUser,
                        onProductClick: onProductClick
                    })
                )
            )
        )
    );
};
