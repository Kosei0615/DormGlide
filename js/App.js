const { useState, useEffect } = React;

console.log('DormGlide App.js loading...');
console.log('React version:', React.version);

const hasSupabaseAuthCallback = () => {
    const searchParams = new URLSearchParams(window.location.search || '');
    const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));

    return (
        searchParams.has('code') ||
        searchParams.has('token_hash') ||
        hashParams.has('access_token') ||
        hashParams.has('refresh_token') ||
        hashParams.has('type') ||
        searchParams.has('type')
    );
};

const getSupabaseAuthCallbackType = () => {
    const searchParams = new URLSearchParams(window.location.search || '');
    const hashParams = new URLSearchParams((window.location.hash || '').replace(/^#/, ''));
    return String(searchParams.get('type') || hashParams.get('type') || '').toLowerCase();
};

const hasSupabaseRecoveryCallback = () => getSupabaseAuthCallbackType() === 'recovery';

const clearSupabaseAuthCallbackFromUrl = () => {
    const url = new URL(window.location.href);
    const authParams = ['code', 'token_hash', 'type', 'access_token', 'refresh_token', 'expires_at', 'expires_in', 'provider_token', 'provider_refresh_token'];

    authParams.forEach((key) => {
        if (url.searchParams.has(key)) {
            url.searchParams.delete(key);
        }
    });

    url.hash = '';
    const nextUrl = `${url.pathname}${url.search ? `?${url.searchParams.toString()}` : ''}`;
    window.history.replaceState({}, document.title, nextUrl || '/');
};

const sanitizePlaceholderListings = (listings = []) => {
    const normalized = Array.isArray(listings) ? listings : [];
    const targets = new Set(['demo', 'food']);
    let removedCount = 0;
    const removedIds = [];

    const keptListings = normalized.filter((listing) => {
        if (removedCount >= 3) return true;
        const title = String(listing?.title || '').trim().toLowerCase();
        if (targets.has(title)) {
            removedCount += 1;
            if (listing?.id) removedIds.push(listing.id);
            return false;
        }
        return true;
    });

    return { keptListings, removedIds };
};

// One-time "We've updated our Terms" gate: shown to logged-in users whose
// recorded terms_version doesn't match the current one. Requires the same
// checkbox as signup; cannot be dismissed without accepting.
const TermsGate = ({ currentUser, onAccepted }) => {
    const [agreed, setAgreed] = React.useState(false);
    const [saving, setSaving] = React.useState(false);

    const accept = async () => {
        if (!agreed || saving) return;
        setSaving(true);
        try {
            await window.DormGlideAuth?.markTermsAccepted?.(currentUser.id);
        } finally {
            setSaving(false);
            onAccepted();
        }
    };

    return React.createElement('div', { className: 'onboarding-overlay', role: 'dialog', 'aria-modal': true },
        React.createElement('div', { className: 'onboarding-card terms-gate-card' },
            React.createElement('div', { className: 'onboarding-glyph', 'aria-hidden': true }, '📋'),
            React.createElement('h2', null, "We've updated our Terms"),
            React.createElement('p', null,
                'Please review and accept the Terms of Service and Privacy Policy to keep using DormGlide.'),
            React.createElement('p', { className: 'terms-gate-change' },
                React.createElement('strong', null, 'What changed: '),
                'listings and services must follow your campus housing rules. For Denison, that is the Student Residence Agreement.'),
            React.createElement('label', { className: 'policy-checkbox-row terms-agree-row' },
                React.createElement('input', {
                    type: 'checkbox',
                    checked: agreed,
                    onChange: (event) => setAgreed(event.target.checked)
                }),
                React.createElement('span', null,
                    'I agree to the ',
                    React.createElement('a', { href: 'terms.html', target: '_blank', rel: 'noopener' }, 'Terms of Service'),
                    ' and ',
                    React.createElement('a', { href: 'privacy.html', target: '_blank', rel: 'noopener' }, 'Privacy Policy')
                )
            ),
            React.createElement('div', { className: 'onboarding-actions' },
                React.createElement('button', {
                    className: 'btn btn-primary',
                    disabled: !agreed || saving,
                    onClick: accept
                },
                    saving && React.createElement('i', { className: 'fas fa-spinner fa-spin' }),
                    'Continue'
                )
            )
        )
    );
};

// Persistent mobile bottom tab bar (hidden on desktop via CSS).
// Logged-out taps on account-gated tabs open the auth modal instead.
const BottomNav = ({ currentPage, currentUser, onNavigate, onShowAuth, unseenMessageCount = 0 }) => {
    const items = [
        { id: 'home', label: 'Browse', glyph: '🛍️' },
        { id: 'wishlist', label: 'Wishlist', glyph: '🔔', needsAuth: true },
        { id: 'sell', label: 'Sell', glyph: '➕' },
        { id: 'messages', label: 'Messages', glyph: '💬', needsAuth: true },
        currentUser
            ? { id: 'dashboard', label: 'Me', glyph: '👤' }
            : { id: '__auth', label: 'Sign up', glyph: '🔑' }
    ];

    const handleTap = (item) => {
        if (item.id === '__auth') {
            onShowAuth('signup');
            return;
        }
        if (item.needsAuth && !currentUser) {
            onShowAuth('login');
            return;
        }
        onNavigate(item.id);
    };

    return React.createElement('nav', {
        className: 'bottom-nav',
        'aria-label': 'Primary'
    }, items.map((item) =>
        React.createElement('button', {
            key: item.id,
            className: `bottom-nav-item ${currentPage === item.id ? 'active' : ''}`,
            onClick: () => handleTap(item),
            'aria-current': currentPage === item.id ? 'page' : undefined
        },
            React.createElement('span', { className: 'bottom-nav-glyph', 'aria-hidden': 'true' }, item.glyph),
            item.id === 'messages' && unseenMessageCount > 0 && React.createElement('span', {
                className: 'bottom-nav-badge'
            }, unseenMessageCount > 9 ? '9+' : unseenMessageCount),
            React.createElement('span', { className: 'bottom-nav-label' }, item.label)
        )
    ));
};

const App = () => {
    console.log('App component initializing...');
    const [currentPage, setCurrentPage] = useState('home');
    const [selectedProduct, setSelectedProduct] = useState(null);

    // Every page change starts at the top. Without this, a phone user who taps a
    // bottom-nav item while scrolled down lands at the footer of the next page,
    // because the browser keeps the old scroll offset and clamps it to the new height.
    React.useLayoutEffect(() => {
        const html = document.documentElement;
        const prev = html.style.scrollBehavior;
        html.style.scrollBehavior = 'auto';
        window.scrollTo(0, 0);
        html.style.scrollBehavior = prev;
    }, [currentPage, selectedProduct?.id]);
    const [currentUser, setCurrentUser] = useState(null);
    const [products, setProducts] = useState([]);
    const [productsLoading, setProductsLoading] = useState(true);
    // Bumps when the profile directory learns new names (see auth.js getUserById).
    const [profileTick, setProfileTick] = useState(0);
    useEffect(() => {
        const onProfiles = () => setProfileTick((t) => t + 1);
        window.addEventListener('dormglide:profiles-updated', onProfiles);
        return () => window.removeEventListener('dormglide:profiles-updated', onProfiles);
    }, []);
    const productsFetchRef = React.useRef(null);

    // Listings are campus-scoped by RLS, so a logged-out fetch returns nothing.
    // Re-run this after every login/logout so the market reflects the session.
    const loadProducts = React.useCallback(() => {
        if (productsFetchRef.current) return productsFetchRef.current;
        if (typeof getProductsFromStorage === 'undefined') return Promise.resolve([]);
        setProductsLoading(true);
        const run = (async () => {
            try {
                const storedProducts = await getProductsFromStorage();
                const { keptListings, removedIds } = sanitizePlaceholderListings(storedProducts || []);
                if (removedIds.length > 0 && window.DormGlideStorage?.deleteProduct) {
                    Promise.allSettled(
                        removedIds.map((listingId) => window.DormGlideStorage.deleteProduct(listingId))
                    ).catch((error) => {
                        console.warn('[DormGlide] Could not fully remove placeholder listings from storage:', error);
                    });
                }
                setProducts(keptListings);
                console.log('Loaded products:', keptListings.length);
                return keptListings;
            } catch (error) {
                console.warn('[DormGlide] Failed to load products:', error);
                return [];
            } finally {
                setProductsLoading(false);
                productsFetchRef.current = null;
            }
        })();
        productsFetchRef.current = run;
        return run;
    }, []);
    const [showAdminPanel, setShowAdminPanel] = useState(false);
    const [showAuthModal, setShowAuthModal] = useState(false);
    const [authModalMode, setAuthModalMode] = useState('login');
    const [showRecoveryModal, setShowRecoveryModal] = useState(false);
    const [newPassword, setNewPassword] = useState('');
    const [resetPasswordError, setResetPasswordError] = useState('');
    const [resetPasswordLoading, setResetPasswordLoading] = useState(false);
    const [notifications, setNotifications] = useState([]);
    const [homeInitialCategory, setHomeInitialCategory] = useState('');
    const [dashboardInitialTab, setDashboardInitialTab] = useState('overview');
    const [unseenMessageCount, setUnseenMessageCount] = useState(0);
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [needsTermsAccept, setNeedsTermsAccept] = useState(false);
    // Storefront mode: 'goods' (DormGlide) | 'glyde' (services). Remembered per device.
    const [mode, setModeState] = useState(() => window.DormGlideGlyde?.getMode() || 'goods');
    const switchMode = (next) => setModeState(window.DormGlideGlyde?.setMode(next) || (next === 'glyde' ? 'glyde' : 'goods'));
    const [sellInitialType, setSellInitialType] = useState(null);

    // Browser-tab / home-screen icon follows the storefront color.
    useEffect(() => {
        const color = mode === 'glyde' ? 'orange' : 'blue';
        const icon = document.querySelector('link[rel="icon"]');
        const touch = document.querySelector('link[rel="apple-touch-icon"]');
        const shortcut = document.querySelector('link[rel="shortcut icon"]');
        if (icon) icon.href = `brand/otter-${color}-32.png`;
        if (shortcut) shortcut.href = `brand/otter-${color}-32.png`;
        if (touch) touch.href = `brand/otter-${color}-180.png`;
    }, [mode]);

    const maybeStartOnboarding = (user) => {
        if (!user?.id || user.onboardedAt) return;
        try {
            if (localStorage.getItem('dormglide_onboarded')) return;
        } catch (_error) { /* storage unavailable */ }
        setShowOnboarding(true);
    };

    // Terms gate: users whose recorded version doesn't match the current one
    // must re-accept — except fresh signups, who already checked the box
    // (recorded silently from the localStorage pending flag).
    const checkTermsGate = (user) => {
        if (!user?.id) return;
        const current = String(window.DORMGLIDE_TERMS_VERSION || '1.0');
        if (user.termsVersion === current) return;

        let localAccepted = null;
        try {
            localAccepted = localStorage.getItem('dormglide_terms_pending')
                || localStorage.getItem('dormglide_terms_accepted');
        } catch (_error) { /* storage unavailable */ }

        if (localAccepted === current) {
            window.DormGlideAuth?.markTermsAccepted?.(user.id);
            try { localStorage.removeItem('dormglide_terms_pending'); } catch (_e) { /* noop */ }
            return;
        }
        setNeedsTermsAccept(true);
    };
    const seenMessageIdsRef = React.useRef(new Set());
    const currentPageRef = React.useRef('home');

    useEffect(() => {
        currentPageRef.current = currentPage;
    }, [currentPage]);

    useEffect(() => {
        let isMounted = true;

        const bootstrapApp = async () => {
            console.log('App bootstrap starting...');
            try {
                const authCallbackPresent = hasSupabaseAuthCallback();
                const authCallbackType = getSupabaseAuthCallbackType();

                if (hasSupabaseRecoveryCallback() && isMounted) {
                    setShowRecoveryModal(true);
                    setShowAuthModal(false);
                }

                if (authCallbackPresent && window.SupabaseClient?.auth?.getSession) {
                    const { data, error } = await window.SupabaseClient.auth.getSession();
                    if (error) {
                        console.warn('[DormGlide] Supabase callback session check failed:', error);
                    }

                    if (data?.session?.user && authCallbackType !== 'recovery' && window.DormGlideToast?.success) {
                        window.DormGlideToast.success('Email confirmed. Welcome to DormGlide!');
                    }

                    if (authCallbackType !== 'recovery') {
                        clearSupabaseAuthCallbackFromUrl();
                    }
                }

                if (window.DormGlideStorage?.initializeDefaultData) {
                    await window.DormGlideStorage.initializeDefaultData();
                } else if (typeof initializeSampleData !== 'undefined') {
                    await initializeSampleData();
                }

                if (typeof getProductsFromStorage !== 'undefined') {
                    await loadProducts();
                } else if (isMounted) {
                    console.warn('getProductsFromStorage not available; using fallback data.');
                    setProducts([
                        {
                            id: '1',
                            title: 'MacBook Air M1',
                            description: 'Barely used MacBook Air with M1 chip.',
                            price: 850,
                            category: 'Electronics',
                            condition: 'Like New',
                            location: 'North Campus',
                            sellerId: 'user1',
                            sellerName: 'Sarah Chen'
                        }
                    ]);
                }

                if (window.DormGlideAuth && typeof window.DormGlideAuth.getCurrentUser === 'function') {
                    const user = await window.DormGlideAuth.getCurrentUser();
                    if (isMounted) {
                        setCurrentUser(user);
                        checkTermsGate(user);
                        maybeStartOnboarding(user);
                        console.log('Current user:', user);
                    }
                }
            } catch (error) {
                console.error('Error during App bootstrap:', error);
            }
        };

        bootstrapApp();

        // Deep link from the public landing page: app.html?auth=signup|login
        // opens the auth modal on arrival (ignored when already logged in).
        try {
            const authParam = new URLSearchParams(window.location.search).get('auth');
            if (authParam === 'signup' || authParam === 'login') {
                window.setTimeout(() => {
                    if (isMounted && !window.DormGlideSupabaseSessionActive) {
                        setAuthModalMode(authParam);
                        setShowAuthModal(true);
                    }
                }, 400);
                const cleanUrl = new URL(window.location.href);
                cleanUrl.searchParams.delete('auth');
                window.history.replaceState({}, document.title, `${cleanUrl.pathname}${cleanUrl.search}`);
            }
        } catch (_error) { /* URL API unavailable */ }

        // Keep React state in sync with the Supabase session: restores the user
        // after token refreshes and clears it on sign-out (including other tabs).
        let authSubscription = null;
        if (window.SupabaseClient?.auth?.onAuthStateChange) {
            const { data } = window.SupabaseClient.auth.onAuthStateChange((event, session) => {
                if (event === 'SIGNED_OUT') {
                    if (isMounted) setCurrentUser(null);
                    loadProducts();
                    return;
                }
                if (event === 'SIGNED_IN') loadProducts();
                if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') && session?.user) {
                    window.DormGlideAuth?.getCurrentUser?.()
                        .then((user) => {
                            if (isMounted && user) setCurrentUser(user);
                        })
                        .catch((error) => {
                            console.warn('[DormGlide] Failed to sync auth state:', error);
                        });
                }
            });
            authSubscription = data?.subscription || null;
        }

        const handleKeyDown = (e) => {
            if (e.ctrlKey && e.shiftKey && e.key === 'A') {
                setShowAdminPanel(true);
            }
        };

        document.addEventListener('keydown', handleKeyDown);

        return () => {
            isMounted = false;
            document.removeEventListener('keydown', handleKeyDown);
            if (authSubscription) authSubscription.unsubscribe();
        };
    }, []);

    const navigateToPage = (page, productId = null, options = {}) => {
        if (page === 'home') {
            setHomeInitialCategory(String(options?.category || '').trim());
        } else if (homeInitialCategory) {
            setHomeInitialCategory('');
        }

        if (page === 'sell') {
            setSellInitialType(options?.listingType || (mode === 'glyde' ? 'service' : null));
        }

        if (page === 'dashboard') {
            setDashboardInitialTab(String(options?.tab || 'overview'));
        } else if (dashboardInitialTab !== 'overview') {
            setDashboardInitialTab('overview');
        }

        if (page === 'messages') {
            setUnseenMessageCount(0);
        }

        setCurrentPage(page);
        if (productId) {
            const product = products.find(p => p.id === productId);
            setSelectedProduct(product);
            
            // Track product view
            if (currentUser && window.DormGlideAuth) {
                window.DormGlideAuth.trackProductView(
                    currentUser.id, 
                    productId, 
                    product?.title || 'Unknown Product'
                );

                if (product && window.DormGlidePersonalization?.recordProductView) {
                    window.DormGlidePersonalization.recordProductView({
                        userId: currentUser.id,
                        listing: product
                    });
                }
            }
        }
    };

    const handleListingDeleted = (listingId) => {
        if (!listingId) return;
        setProducts((prev) => prev.filter((item) => item.id !== listingId));
        setSelectedProduct((prev) => {
            if (!prev || prev.id !== listingId) return prev;
            return null;
        });
    };

    const addProduct = async (newProduct) => {
        try {
            const persistedProduct = await (window.DormGlideStorage?.createProduct?.(newProduct) || Promise.resolve(newProduct));
            setProducts(prev => [...prev, persistedProduct]);

            return persistedProduct;
        } catch (error) {
            console.error('Failed to add product:', error);
            throw error;
        }
    };

    const handleProductUpdate = (updatedProduct) => {
        if (!updatedProduct?.id) return;
        setProducts((prev) => prev.map((item) => (item.id === updatedProduct.id ? { ...item, ...updatedProduct } : item)));
        setSelectedProduct((prev) => {
            if (!prev || prev.id !== updatedProduct.id) return prev;
            return { ...prev, ...updatedProduct };
        });
    };

    const handleAuthSuccess = (user) => {
        setCurrentUser(user);
        loadProducts();
        checkTermsGate(user);
        maybeStartOnboarding(user);
        console.log('User logged in:', user);
    };

    const openAuthModal = (mode = 'login') => {
        const safeMode = mode === 'signup' ? 'signup' : 'login';
        setAuthModalMode(safeMode);
        setShowAuthModal(true);
    };

    const handleLogout = async () => {
        if (window.DormGlideAuth && typeof window.DormGlideAuth.logoutUser === 'function') {
            await window.DormGlideAuth.logoutUser();
        }
        setCurrentUser(null);
        setCurrentPage('home');
        setNotifications([]);
        seenMessageIdsRef.current.clear();
        console.log('User logged out');
    };

    const handleSetNewPassword = async (e) => {
        e.preventDefault();
        setResetPasswordError('');

        const password = String(newPassword || '').trim();
        if (password.length < 6) {
            setResetPasswordError('Password must be at least 6 characters.');
            return;
        }

        if (!window.SupabaseClient?.auth?.updateUser) {
            setResetPasswordError('Password update is unavailable right now. Please try again later.');
            return;
        }

        setResetPasswordLoading(true);
        try {
            const { error } = await window.SupabaseClient.auth.updateUser({ password });
            if (error) {
                setResetPasswordError(error.message || 'Unable to update password. Please try again.');
                return;
            }

            window.history.replaceState({}, '', window.location.pathname);
            if (window.SupabaseClient?.auth?.signOut) {
                await window.SupabaseClient.auth.signOut();
            }

            setShowRecoveryModal(false);
            setNewPassword('');
            setCurrentUser(null);
            setShowAuthModal(true);
            window.DormGlideToast?.success('Password updated! Please log in.');
        } catch (error) {
            console.error('[DormGlide] Password update failed:', error);
            setResetPasswordError('Unable to update password. Please try again.');
        } finally {
            setResetPasswordLoading(false);
        }
    };

    useEffect(() => {
        if (!currentUser?.id || !window.DormGlideChat?.subscribeToConversationUpdates) {
            return;
        }

        const removeNotification = (id) => {
            setNotifications((prev) => prev.filter((item) => item.id !== id));
        };

        const unsubscribe = window.DormGlideChat.subscribeToConversationUpdates(currentUser.id, (payload) => {
            const message = payload?.message;
            if (!message) {
                return;
            }

            const isIncoming = message.receiverId === currentUser.id && message.senderId !== currentUser.id;
            const isOutgoing = message.senderId === currentUser.id;
            if (!isIncoming && !isOutgoing) return;

            if (seenMessageIdsRef.current.has(message.id)) {
                return;
            }
            seenMessageIdsRef.current.add(message.id);

            // Unread badge on the Messages tab (cleared on visiting Messages).
            if (isIncoming && currentPageRef.current !== 'messages') {
                setUnseenMessageCount((count) => Math.min(count + 1, 99));
            }

            const sender = window.DormGlideAuth?.getUserById?.(message.senderId);
            const receiver = window.DormGlideAuth?.getUserById?.(message.receiverId);
            const toastId = `toast_${message.id || Date.now()}`;
            const toast = {
                id: toastId,
                title: isIncoming
                    ? `New message from ${sender?.name || 'DormGlide user'}`
                    : `Message sent to ${receiver?.name || 'DormGlide user'}`,
                body: String(message.body || '').slice(0, 120)
            };

            setNotifications((prev) => [...prev, toast].slice(-4));
            window.setTimeout(() => removeNotification(toastId), 4500);

            if (isIncoming && 'Notification' in window && Notification.permission === 'granted') {
                try {
                    new Notification(toast.title, { body: toast.body || 'Open DormGlide to reply.' });
                } catch (_error) {
                    // Browser notification support varies by platform.
                }
            }
        });

        return () => {
            if (unsubscribe) unsubscribe();
        };
    }, [currentUser?.id]);

    useEffect(() => {
        if (!currentUser?.id || !('Notification' in window)) return;
        if (Notification.permission === 'default') {
            Notification.requestPermission().catch(() => {});
        }
    }, [currentUser?.id]);

    const renderCurrentPage = () => {
        switch (currentPage) {
            case 'home':
                return React.createElement(HomePage, {
                    mode: mode,
                    onSwitchMode: switchMode,
                    products: products,
                    productsLoading: productsLoading,
                    onProductClick: (productId) => navigateToPage('product-detail', productId),
                    onNavigate: navigateToPage,
                    currentUser: currentUser,
                    onShowAuth: (mode) => openAuthModal(mode),
                    initialCategory: homeInitialCategory
                });
            case 'product-detail':
                return React.createElement(ProductDetailPage, {
                    profileTick: profileTick,
                    product: selectedProduct,
                    onNavigate: navigateToPage,
                    currentUser: currentUser,
                    onShowAuth: (mode) => openAuthModal(mode),
                    onProductUpdate: handleProductUpdate,
                    onListingDeleted: handleListingDeleted,
                    allProducts: products
                });
            case 'sell':
                return React.createElement(SellPage, {
                    initialListingType: sellInitialType,
                    onNavigate: navigateToPage,
                    onProductAdd: addProduct,
                    currentUser: currentUser,
                    onShowAuth: (mode) => openAuthModal(mode)
                });
            case 'profile':
                return React.createElement(ProfilePage, {
                    onNavigate: navigateToPage,
                    currentUser: currentUser,
                    setCurrentUser: setCurrentUser,
                    userProducts: products.filter(p => p.sellerId === currentUser?.id),
                    onShowAuth: (mode) => openAuthModal(mode),
                    onListingDeleted: handleListingDeleted
                });
            case 'dashboard':
                return React.createElement(UserDashboard, {
                    profileTick: profileTick,
                    currentUser: currentUser,
                    onNavigate: navigateToPage,
                    initialTab: dashboardInitialTab,
                    onListingDeleted: handleListingDeleted
                });
            case 'messages':
                return React.createElement(MessagesPage, {
                    profileTick: profileTick,
                    currentUser: currentUser,
                    onNavigate: navigateToPage
                });
            case 'wishlist':
                return React.createElement(WishlistPage, {
                    currentUser: currentUser,
                    onNavigate: navigateToPage,
                    onShowAuth: (mode) => openAuthModal(mode)
                });
            case 'how-it-works':
                return React.createElement(HowItWorksPage, {
                    onNavigate: navigateToPage,
                    currentUser: currentUser
                });
            case 'privacy-policy':
                return React.createElement(PrivacyPolicyPage, {
                    onNavigate: navigateToPage,
                    currentUser: currentUser
                });
            case 'delivery':
                return React.createElement(DeliveryPage, {
                    currentUser: currentUser,
                    onNavigate: navigateToPage,
                    onShowAuth: (mode) => openAuthModal(mode)
                });
            case 'admin':
                return React.createElement(AdminDashboard, {
                    currentUser: currentUser,
                    onNavigate: navigateToPage
                });
            default:
                return React.createElement(HomePage, {
                    mode: mode,
                    onSwitchMode: switchMode,
                    products: products,
                    productsLoading: productsLoading,
                    onProductClick: (productId) => navigateToPage('product-detail', productId),
                    onNavigate: navigateToPage,
                    currentUser: currentUser,
                    onShowAuth: (mode) => openAuthModal(mode),
                    initialCategory: homeInitialCategory
                });
        }
    };

    return React.createElement('div', { className: 'app', 'data-mode': mode === 'glyde' ? 'glyde' : 'goods' },
        React.createElement(Header, {
            mode: mode,
            currentPage: currentPage,
            onNavigate: navigateToPage,
            currentUser: currentUser,
            onShowAuth: (mode) => openAuthModal(mode),
            onLogout: handleLogout
        }),
        React.createElement('main', { className: 'main-content' },
            renderCurrentPage()
        ),
        React.createElement(Footer, {
            onNavigate: navigateToPage
        }),

        React.createElement(BottomNav, {
            currentPage: currentPage,
            currentUser: currentUser,
            onNavigate: navigateToPage,
            onShowAuth: openAuthModal,
            unseenMessageCount: unseenMessageCount
        }),
        
        // Terms re-acceptance gate (blocks everything until accepted)
        needsTermsAccept && currentUser && React.createElement(TermsGate, {
            currentUser: currentUser,
            onAccepted: () => setNeedsTermsAccept(false)
        }),

        // First-time walkthrough (once per account, always skippable) —
        // waits until the terms gate is cleared.
        !needsTermsAccept && showOnboarding && currentUser && window.DormGlideOnboarding && React.createElement(window.DormGlideOnboarding, {
            currentUser: currentUser,
            onDone: () => setShowOnboarding(false),
            onNavigate: navigateToPage
        }),

        // Auth Modal
        showAuthModal && React.createElement(AuthModal, {
            onClose: () => setShowAuthModal(false),
            onAuthSuccess: handleAuthSuccess,
            initialMode: authModalMode
        }),

        // Password Recovery Modal
        showRecoveryModal && React.createElement('div', {
            className: 'auth-modal-overlay',
            onClick: (event) => {
                if (event.target.className === 'auth-modal-overlay') {
                    setShowRecoveryModal(false);
                }
            }
        },
            React.createElement('div', { className: 'auth-modal' },
                React.createElement('button', {
                    className: 'auth-modal-close icon-btn',
                    title: 'Close',
                    'aria-label': 'Close',
                    onClick: () => setShowRecoveryModal(false)
                }, React.createElement('i', { className: 'fa-solid fa-xmark' })),

                React.createElement('div', { className: 'auth-modal-header' },
                    React.createElement('h2', null, 'Set New Password'),
                    React.createElement('p', null, 'Create a new password for your DormGlide account.')
                ),

                resetPasswordError && React.createElement('div', { className: 'auth-error' },
                    React.createElement('i', { className: 'fas fa-exclamation-circle' }),
                    resetPasswordError
                ),

                React.createElement('form', { className: 'auth-form', onSubmit: handleSetNewPassword },
                    React.createElement('div', { className: 'form-group' },
                        React.createElement('label', null, 'New Password'),
                        React.createElement('input', {
                            type: 'password',
                            value: newPassword,
                            onChange: (event) => {
                                setNewPassword(event.target.value);
                                setResetPasswordError('');
                            },
                            placeholder: 'Enter a new password',
                            minLength: 6,
                            required: true,
                            autoComplete: 'new-password'
                        })
                    ),

                    React.createElement('button', {
                        type: 'submit',
                        className: 'btn btn-primary btn-block',
                        disabled: resetPasswordLoading
                    },
                        resetPasswordLoading && React.createElement('i', { className: 'fas fa-spinner fa-spin' }),
                        resetPasswordLoading ? 'Updating password...' : 'Update password'
                    )
                )
            )
        ),
        
        // Admin Panel (hidden by default, activated with Ctrl+Shift+A)
        showAdminPanel && React.createElement(AdminPanel, {
            onClose: () => setShowAdminPanel(false)
        }),

        notifications.length > 0 && React.createElement('div', {
            style: {
                position: 'fixed',
                right: '16px',
                top: '84px',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
                zIndex: 1200,
                maxWidth: '320px'
            }
        }, notifications.map((item) =>
            React.createElement('div', {
                key: item.id,
                onClick: () => navigateToPage('messages'),
                style: {
                    background: '#ffffff',
                    border: '1px solid #e5e7eb',
                    borderRadius: '12px',
                    boxShadow: '0 8px 20px rgba(0,0,0,0.08)',
                    padding: '10px 12px',
                    cursor: 'pointer'
                }
            },
                React.createElement('div', { style: { fontWeight: 600, marginBottom: '2px' } }, item.title),
                React.createElement('div', { style: { fontSize: '0.9rem', color: '#4b5563' } }, item.body || 'Tap to open messages')
            )
        ))
    );
};

// Render the app
console.log('Attempting to render DormGlide app...');
try {
    const rootElement = document.getElementById('root');
    if (!rootElement) {
        throw new Error('Root element not found');
    }
    
    console.log('Root element found, rendering...');
    if (ReactDOM.createRoot) {
        // React 18+
        console.log('Using React 18 createRoot');
        const root = ReactDOM.createRoot(rootElement);
        root.render(React.createElement(App));
    } else {
        // React 17 fallback
        console.log('Using React 17 render');
        ReactDOM.render(React.createElement(App), rootElement);
    }
    console.log('DormGlide app rendered successfully!');
} catch (error) {
    console.error('Error rendering DormGlide app:', error);
    // Fallback: show error message
    document.getElementById('root').innerHTML = `
        <div style="padding: 2rem; text-align: center; font-family: Arial, sans-serif;">
            <h2 style="color: #dc3545;">⚠️ App Loading Error</h2>
            <p>There was an issue loading DormGlide. Please refresh the page.</p>
            <p style="color: #666; font-size: 0.9rem;">Error: ${error.message}</p>
        </div>
    `;
}
