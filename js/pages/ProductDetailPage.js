const ProductDetailPage = ({ product, onNavigate, currentUser, onShowAuth, onProductUpdate, onListingDeleted, allProducts = [], profileTick = 0 }) => {
    const [isImageModalOpen, setIsImageModalOpen] = React.useState(false);
    const [currentImageIndex, setCurrentImageIndex] = React.useState(0);
    const [isSaved, setIsSaved] = React.useState(false);
    const [isChatOpen, setIsChatOpen] = React.useState(false);
    const [sellerProfile, setSellerProfile] = React.useState(null);
    const [sellerRatingSummary, setSellerRatingSummary] = React.useState({ average: 0, count: 0 });
    const [isSavingStatus, setIsSavingStatus] = React.useState(false);
    const [isRequestingPurchase, setIsRequestingPurchase] = React.useState(false);
    const [purchaseRequests, setPurchaseRequests] = React.useState([]);

    const toast = window.DormGlideToast || {
        success: () => {},
        error: () => {},
        warning: () => {},
        info: () => {}
    };

    if (!product) {
        return React.createElement('div', { className: 'product-detail-page' },
            React.createElement('div', { className: 'error-state' },
                React.createElement('i', { className: 'fas fa-exclamation-triangle' }),
                React.createElement('h2', null, 'Product not found'),
                React.createElement('p', null, 'The product you\'re looking for does not exist or has been removed.'),
                React.createElement('button', {
                    className: 'btn btn-primary',
                    onClick: () => onNavigate('home')
                }, 'Back to Browse')
            )
        );
    }

    const formatPrice = (price) => {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD'
        }).format(price);
    };

    const timeAgo = (date) => {
        const now = new Date();
        const diff = now - new Date(date);
        const days = Math.floor(diff / (1000 * 60 * 60 * 24));

        if (days === 0) return 'Today';
        if (days === 1) return '1 day ago';
        if (days < 7) return `${days} days ago`;
        if (days < 30) return `${Math.floor(days / 7)} weeks ago`;
        return `${Math.floor(days / 30)} months ago`;
    };

    const formatTimelineDate = (value) => {
        if (!value) return 'Pending';
        return new Date(value).toLocaleString([], {
            month: 'short',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    };

    const refreshListingState = React.useCallback(async () => {
        if (!product?.id || !window.DormGlideStorage?.fetchListingById) return;
        try {
            const latest = await window.DormGlideStorage.fetchListingById(product.id);
            if (latest && onProductUpdate) {
                onProductUpdate(latest);
            }
        } catch (error) {
            console.error('[DormGlide] Failed to refresh listing state:', error);
        }
    }, [product?.id, onProductUpdate]);

    const refreshPurchaseRequests = React.useCallback(async () => {
        if (!product?.id || !window.DormGlideStorage?.fetchPurchaseRequests) {
            setPurchaseRequests([]);
            return;
        }
        try {
            const requests = await window.DormGlideStorage.fetchPurchaseRequests(product.id);
            setPurchaseRequests(Array.isArray(requests) ? requests : []);
        } catch (error) {
            console.error('[DormGlide] Failed to fetch purchase requests:', error);
            setPurchaseRequests([]);
        }
    }, [product?.id]);

    React.useEffect(() => {
        let isMounted = true;

        const loadSavedState = async () => {
            if (!currentUser?.id || !product?.id) {
                if (isMounted) setIsSaved(false);
                return;
            }

            try {
                if (window.DormGlidePersonalization?.isListingWishlisted) {
                    const saved = await window.DormGlidePersonalization.isListingWishlisted(currentUser.id, product.id);
                    if (isMounted) setIsSaved(Boolean(saved));
                    return;
                }

                if (isMounted) setIsSaved(false);
            } catch (error) {
                console.warn('[DormGlide] Failed to load saved state:', error);
                if (isMounted) setIsSaved(false);
            }
        };

        loadSavedState();
        return () => {
            isMounted = false;
        };
    }, [currentUser?.id, product?.id]);

    React.useEffect(() => {
        if (!product?.sellerId || !window.DormGlideAuth?.getUserById) {
            setSellerProfile(null);
            return;
        }
        const seller = window.DormGlideAuth.getUserById(product.sellerId);
        setSellerProfile(seller);
    }, [product?.sellerId, profileTick]);

    React.useEffect(() => {
        let isMounted = true;
        const loadRating = async () => {
            if (!product?.sellerId || !window.DormGlideAuth?.getSellerRatingSummary) return;
            try {
                const summary = await window.DormGlideAuth.getSellerRatingSummary(product.sellerId);
                if (isMounted) {
                    setSellerRatingSummary(summary || { average: 0, count: 0 });
                }
            } catch (error) {
                console.warn('[DormGlide] Failed to load seller rating summary:', error);
            }
        };
        loadRating();
        return () => {
            isMounted = false;
        };
    }, [product?.sellerId]);

    React.useEffect(() => {
        refreshPurchaseRequests();
    }, [refreshPurchaseRequests, currentUser?.id]);

    // When the seller opens chat from a deal panel, talk to that buyer
    // instead of the default (seller) participant.
    const [chatBuyerId, setChatBuyerId] = React.useState(null);

    // Swipeable gallery plumbing (scroll-snap track).
    const galleryTrackRef = React.useRef(null);

    const scrollGalleryTo = (index) => {
        const track = galleryTrackRef.current;
        const total = (product?.images?.length || 1);
        const clamped = Math.max(0, Math.min(total - 1, index));
        setCurrentImageIndex(clamped);
        if (track) {
            track.scrollTo({ left: clamped * track.clientWidth, behavior: 'smooth' });
        }
    };

    const handleGalleryScroll = () => {
        const track = galleryTrackRef.current;
        if (!track || track.clientWidth === 0) return;
        const index = Math.round(track.scrollLeft / track.clientWidth);
        setCurrentImageIndex((prev) => (prev === index ? prev : index));
    };

    const chatParticipant = React.useMemo(() => {
        if (chatBuyerId) {
            const buyer = window.DormGlideAuth?.getUserById?.(chatBuyerId);
            return {
                id: chatBuyerId,
                name: buyer?.name || 'Buyer',
                phone: buyer?.phone || ''
            };
        }
        if (sellerProfile) {
            return {
                id: sellerProfile.id,
                name: sellerProfile.name || product?.sellerName,
                phone: sellerProfile.phone || product?.contactInfo
            };
        }
        return {
            id: product?.sellerId,
            name: product?.sellerName,
            phone: product?.contactInfo
        };
    }, [chatBuyerId, sellerProfile, product, profileTick]);

    const ensureAuthenticated = (message) => {
        if (currentUser) return true;
        toast.warning(message || 'Please log in or create an account to continue.');
        if (onShowAuth) {
            onShowAuth();
        } else {
            onNavigate('profile');
        }
        return false;
    };

    const handleChatWithSeller = () => {
        if (!ensureAuthenticated('Please log in to chat with the seller.')) return;
        if (!product.sellerId) {
            toast.error('This listing is missing seller details.');
            return;
        }
        if (currentUser.id === product.sellerId) {
            toast.info('This is your own listing.');
            return;
        }
        setChatBuyerId(null);
        setIsChatOpen(true);
    };

    const handleBuyNow = async () => {
        if (!ensureAuthenticated('Log in to start the purchase flow.')) return;

        const currentStatus = String(product?.status || 'available').toLowerCase();
        if (currentStatus === 'sold') {
            toast.info('This item is already sold.');
            return;
        }

        if (!product?.sellerId) {
            toast.error('This listing is missing seller details.');
            return;
        }

        if (currentUser.id === product.sellerId) {
            toast.info('This is your own listing.');
            return;
        }

        if (!window.DormGlideStorage?.requestPurchase || !product?.id) {
            toast.error('Purchase requests are unavailable right now.');
            return;
        }

        setIsRequestingPurchase(true);
        try {
            await window.DormGlideStorage.requestPurchase({
                listingId: product.id,
                buyerId: currentUser.id,
                sellerId: product.sellerId,
                kind: isServiceListing ? 'booking' : 'purchase'
            });

            await refreshPurchaseRequests();
            await refreshListingState();
            toast.success('Purchase request sent! The seller will be notified.');
        } catch (error) {
            console.error('[DormGlide] Failed to send purchase request:', error);
            toast.error('Unable to send purchase request right now.');
        } finally {
            setIsRequestingPurchase(false);
        }
    };

    const handleRespondToRequest = async (request, decision) => {
        if (!isSellerOwner || !product?.id || !request?.id || isSavingStatus) return;

        setIsSavingStatus(true);
        try {
            if (window.DormGlideStorage?.respondToPurchaseRequest) {
                await window.DormGlideStorage.respondToPurchaseRequest({
                    listingId: product.id,
                    purchaseRequestId: request.id,
                    decision,
                    buyerId: request.buyerId || null
                });
            } else if (String(decision).toLowerCase() === 'accepted' && window.DormGlideStorage?.confirmPurchase) {
                await window.DormGlideStorage.confirmPurchase({
                    listingId: product.id,
                    purchaseRequestId: request.id,
                    buyerId: request.buyerId || null
                });
            }

            await refreshPurchaseRequests();
            await refreshListingState();
            toast.success(String(decision).toLowerCase() === 'accepted'
                ? 'Purchase request accepted and listing marked sold.'
                : 'Purchase request declined. Buyer has been notified.');
        } catch (error) {
            console.error('[DormGlide] Failed responding to purchase request:', error);
            toast.error('Unable to update this purchase request right now.');
        } finally {
            setIsSavingStatus(false);
        }
    };

    const saveProductStatus = async (nextStatus) => {
        if (!currentUser?.id || currentUser.id !== product?.sellerId || !product?.id) return;

        const normalized = String(nextStatus || '').toLowerCase();
        setIsSavingStatus(true);
        try {
            if (normalized === 'sold') {
                const pendingRequest = purchaseRequests.find((request) => request?.status === 'pending');

                if (window.DormGlideStorage?.confirmPurchase) {
                    await window.DormGlideStorage.confirmPurchase({
                        listingId: product.id,
                        purchaseRequestId: pendingRequest?.id || null,
                        buyerId: pendingRequest?.buyerId || product?.buyerId || null
                    });
                } else if (window.DormGlideStorage?.updateProduct) {
                    const now = new Date().toISOString();
                    await window.DormGlideStorage.updateProduct(product.id, {
                        ...product,
                        status: 'sold',
                        buyerId: pendingRequest?.buyerId || product?.buyerId || null,
                        purchasedAt: now,
                        soldAt: now,
                        sellerConfirmedAt: now
                    });
                }

                toast.success('Sale confirmed! The item has been marked as sold.');
            } else {
                await window.DormGlideStorage.updateProduct(product.id, {
                    ...product,
                    status: 'available',
                    requestedAt: null,
                    purchasedAt: null,
                    soldAt: null,
                    buyerId: null,
                    soldMethod: null,
                    buyerConfirmedAt: null,
                    sellerConfirmedAt: null
                });
                toast.success('Listing is available again.');
            }

            await refreshPurchaseRequests();
            await refreshListingState();
        } catch (error) {
            console.error('[DormGlide] Failed updating listing status:', error);
            toast.error('Unable to update listing status right now.');
        } finally {
            setIsSavingStatus(false);
        }
    };

    const handleToggleSave = async () => {
        if (!ensureAuthenticated('Log in to save this item.')) return;
        try {
            if (!window.DormGlidePersonalization?.toggleWishlist) {
                toast.error('Wishlist is not available right now.');
                return;
            }

            const result = await window.DormGlidePersonalization.toggleWishlist(currentUser.id, product.id);
            if (!result?.success) {
                toast.error(result?.message || 'Unable to update wishlist right now.');
                return;
            }

            const saved = Boolean(result.saved);
            setIsSaved(saved);

            if (saved) {
                if (confirm('Saved! Open your Saved Items now?')) {
                    onNavigate('dashboard', null, { tab: 'wishlist' });
                }
            } else {
                toast.info('Removed from your saved items.');
            }
        } catch (error) {
            console.error('[DormGlide] Failed updating wishlist from detail page:', error);
            toast.error('Unable to update wishlist right now.');
        }
    };

    const handleRateSeller = async () => {
        if (!ensureAuthenticated('Please log in to rate this seller.')) return;
        if (!product?.sellerId || currentUser?.id === product.sellerId) {
            toast.warning('You cannot rate your own listing.');
            return;
        }
        if (!window.DormGlideAuth?.submitSellerRating) {
            toast.error('Rating service is unavailable right now.');
            return;
        }

        const raw = window.prompt('Rate this seller from 1 to 5 stars (e.g. 5):');
        if (raw === null) return;
        const rating = Number(raw);
        if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
            toast.warning('Please enter a number between 1 and 5.');
            return;
        }

        const comment = window.prompt('Optional review comment (max 280 chars):', '') || '';

        try {
            const result = await window.DormGlideAuth.submitSellerRating({
                sellerId: product.sellerId,
                buyerId: currentUser.id,
                productId: product.id,
                rating,
                comment
            });

            if (!result.success) {
                toast.error('Unable to submit rating right now.');
                return;
            }

            setSellerRatingSummary(result.summary || { average: rating, count: 1 });
            toast.success('Thanks! Your seller rating has been submitted.');
        } catch (error) {
            console.error('[DormGlide] Failed to submit seller rating:', error);
            toast.error('Unable to submit rating right now.');
        }
    };

    const handleDeleteListing = async () => {
        if (!isSellerOwner || !product?.id || !window.DormGlideStorage?.deleteProduct) return;

        const confirmed = window.confirm('Delete this listing? This action cannot be undone.');
        if (!confirmed) return;

        setIsSavingStatus(true);
        try {
            await window.DormGlideStorage.deleteProduct(product.id);
            // Best-effort: remove the listing's photos from Storage (owner-only per RLS).
            window.DormGlidePhotos?.deleteListingPhotoUrls?.(product.images || []);
            // Drop it from the market list already in memory, or it reappears on Browse until a full reload.
            if (onListingDeleted) onListingDeleted(product.id);
            toast.success('Listing deleted successfully.');
            onNavigate('dashboard', null, { tab: 'sales' });
        } catch (error) {
            console.error('[DormGlide] Failed to delete listing from detail page:', error);
            toast.error('Unable to delete this listing right now.');
        } finally {
            setIsSavingStatus(false);
        }
    };

    // Glyde: service listings get booking labels instead of purchase labels.
    const isServiceListing = Boolean(window.DormGlideGlyde?.isService(product));

    // Reserve-ahead listing state
    const reserveDate = product?.availableFrom ? new Date(`${product.availableFrom}T00:00:00`) : null;
    const isReserveListing = Boolean(reserveDate && !Number.isNaN(reserveDate.getTime()) && reserveDate > new Date());
    const handoffLabel = isReserveListing
        ? reserveDate.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
        : '';

    const listingStatusRaw = String(product?.status || 'available').toLowerCase();
    const listingStatus = listingStatusRaw === 'active' ? 'available' : listingStatusRaw;
    const isSellerOwner = Boolean(currentUser?.id && product?.sellerId && currentUser.id === product.sellerId);
    const myPurchaseRequest = purchaseRequests.find((request) => request?.buyerId === currentUser?.id) || null;
    const sellerIncomingRequests = purchaseRequests.filter((request) => request?.sellerId === currentUser?.id);
    const sellerPendingRequest = sellerIncomingRequests.find((request) => request?.status === 'pending') || null;
    const pendingBuyerName = sellerPendingRequest?.buyerId
        ? (window.DormGlideAuth?.getUserById?.(sellerPendingRequest.buyerId)?.name || sellerPendingRequest.buyerId)
        : '';
    const isRequestAlreadySent = Boolean(myPurchaseRequest && ['pending', 'accepted', 'meetup_arranged'].includes(myPurchaseRequest.status));
    const buyerDealRequest = myPurchaseRequest && myPurchaseRequest.status !== 'declined' ? myPurchaseRequest : null;
    const sellerActiveRequests = sellerIncomingRequests.filter((request) =>
        ['pending', 'accepted', 'meetup_arranged'].includes(request?.status));

    const safetyTips = [
        {
            icon: 'fas fa-people-group',
            bubble: 'tip-blue',
            text: 'Meet in a public place on campus (library, student union, cafeteria)'
        },
        {
            icon: 'fas fa-user-friends',
            bubble: 'tip-indigo',
            text: 'Bring a friend when meeting to exchange items'
        },
        {
            icon: 'fas fa-mobile-screen',
            bubble: 'tip-green',
            text: 'Use digital payment (Zelle, Venmo) and avoid carrying large amounts of cash'
        },
        {
            icon: 'fas fa-magnifying-glass',
            bubble: 'tip-amber',
            text: 'Inspect the item thoroughly before paying'
        },
        {
            icon: 'fas fa-lock',
            bubble: 'tip-red',
            text: 'Never share your login credentials, SSN, or bank account details'
        },
        {
            icon: 'fas fa-heart-pulse',
            bubble: 'tip-rose',
            text: 'If something feels off, trust your gut and back out of the deal'
        },
        {
            icon: 'fas fa-flag',
            bubble: 'tip-slate',
            text: 'Report suspicious listings to DormGlide support'
        }
    ];

    const images = product.images && product.images.length > 0
        ? product.images
        : [product.image || 'https://via.placeholder.com/600x400?text=No+Image'];

    const similarListings = (Array.isArray(allProducts) ? allProducts : [])
        .filter((candidate) => candidate?.id !== product.id)
        .filter((candidate) => String(candidate?.category || '').toLowerCase() === String(product?.category || '').toLowerCase())
        .slice(0, 4);

    return React.createElement('div', { className: 'product-detail-page' },
        React.createElement('div', { className: 'product-detail-container' },
            React.createElement('button', {
                className: 'back-btn icon-btn',
                title: 'Back',
                'aria-label': 'Back',
                onClick: () => onNavigate('home')
            },
                React.createElement('i', { className: 'fa-solid fa-arrow-left' })
            ),

            React.createElement('div', { className: 'product-detail-content' },
                // Swipeable photo gallery: native scroll-snap (smooth on phones,
                // no library), arrows + dots for desktop, thumbnails below.
                React.createElement('div', { className: 'product-images' },
                    React.createElement('div', { className: 'pdp-gallery' },
                        React.createElement('div', {
                            className: 'pdp-gallery-track',
                            ref: galleryTrackRef,
                            onScroll: handleGalleryScroll
                        },
                            images.map((image, index) =>
                                React.createElement('img', {
                                    key: index,
                                    src: image,
                                    alt: `${product.title} photo ${index + 1}`,
                                    className: 'pdp-gallery-slide',
                                    loading: index === 0 ? 'eager' : 'lazy',
                                    onClick: () => setIsImageModalOpen(true)
                                })
                            )
                        ),
                        images.length > 1 && React.createElement('button', {
                            className: 'pdp-gallery-arrow prev',
                            'aria-label': 'Previous photo',
                            disabled: currentImageIndex === 0,
                            onClick: () => scrollGalleryTo(currentImageIndex - 1)
                        }, React.createElement('i', { className: 'fas fa-chevron-left' })),
                        images.length > 1 && React.createElement('button', {
                            className: 'pdp-gallery-arrow next',
                            'aria-label': 'Next photo',
                            disabled: currentImageIndex === images.length - 1,
                            onClick: () => scrollGalleryTo(currentImageIndex + 1)
                        }, React.createElement('i', { className: 'fas fa-chevron-right' })),
                        images.length > 1 && React.createElement('div', { className: 'pdp-gallery-dots' },
                            images.map((_, index) => React.createElement('span', {
                                key: index,
                                className: `pdp-gallery-dot ${index === currentImageIndex ? 'active' : ''}`
                            }))
                        )
                    ),
                    images.length > 1 && React.createElement('div', { className: 'thumbnail-strip' },
                        images.map((image, index) =>
                            React.createElement('img', {
                                key: index,
                                src: image,
                                alt: `${product.title} ${index + 1}`,
                                className: index === currentImageIndex ? 'active' : '',
                                onClick: () => scrollGalleryTo(index)
                            })
                        )
                    )
                ),

                React.createElement('div', { className: 'product-info-detail' },
                    React.createElement('div', { className: 'product-header' },
                        React.createElement('h1', null, product.title),
                        React.createElement('div', { className: 'product-price-large' },
                            isServiceListing ? window.DormGlideGlyde.formatRate(product) : formatPrice(product.price)),
                        React.createElement('div', { className: `listing-status-badge listing-status-${isServiceListing ? 'available' : listingStatus}` },
                            React.createElement('span', { className: 'status-dot' }),
                            isServiceListing ? 'Bookable' : (listingStatus === 'sold' ? 'Sold' : (listingStatus === 'pending' ? 'Pending' : 'Available'))
                        ),
                        React.createElement('div', { className: 'product-badges' },
                            !isServiceListing && React.createElement('span', { className: `condition-badge condition-${String(product.condition || 'good').toLowerCase()}` }, product.condition),
                            isServiceListing && React.createElement('span', { className: 'service-category-chip' },
                                `${window.DormGlideGlyde.categoryGlyph(product.serviceCategory)} ${product.serviceCategory || 'Service'}`),
                            !isServiceListing && React.createElement('span', { className: 'category-badge' },
                                React.createElement('i', { className: 'fas fa-tag' }),
                                product.category
                            )
                        ),
                        isServiceListing && React.createElement('div', { className: 'service-detail-lines' },
                            product.availabilityNote && React.createElement('p', null, '🗓️ ', product.availabilityNote),
                            product.locationNote && React.createElement('p', null, '📍 ', window.DormGlideGlyde.locationLabel(product.locationNote))
                        )
                    ),

                    // Trust strip: answers "is this safe / when do I pay" at a glance.
                    React.createElement('div', { className: 'trust-strip' },
                        React.createElement('span', null, '✅ Verified ',
                            (currentUser?.schoolName || 'school'), ' student'),
                        React.createElement('span', null, isServiceListing ? '🏫 Meet on campus first' : '🏫 Meet on campus'),
                        React.createElement('span', null, isServiceListing ? '💵 Pay at the session' : '💵 Pay at pickup'),
                        React.createElement('button', {
                            className: 'trust-strip-link',
                            onClick: () => onNavigate('how-it-works')
                        }, 'How deals work →')
                    ),

                    // Glyde services: provider trust card + safety layer
                    isServiceListing && window.DormGlideProviderCard && React.createElement(window.DormGlideProviderCard, {
                        product, currentUser
                    }),
                    isServiceListing && React.createElement('div', { className: 'service-safety' },
                        React.createElement('p', null, '🔞 Providers on Glyde are students 18 or older.'),
                        React.createElement('p', null, '🏫 Meet in public campus spaces for first sessions.'),
                        !isSellerOwner && window.DormGlideReportButton && React.createElement(window.DormGlideReportButton, {
                            targetType: 'listing', targetId: product.id, currentUser, label: 'Report this listing'
                        })
                    ),

                    // Large items: moving help pointer (Services tab doesn't exist
                    // yet — text is founder-editable in app.html config).
                    !isServiceListing && ['furniture', 'kitchen'].includes(String(product.category || '').toLowerCase())
                        && window.DORMGLIDE_MOVING_HELP_TEXT
                        && React.createElement('p', { className: 'moving-help-line' },
                            '🚚 ', window.DORMGLIDE_MOVING_HELP_TEXT),

                    isReserveListing && React.createElement('div', { className: 'reserve-banner' },
                        React.createElement('span', { className: 'reserve-banner-icon', 'aria-hidden': true }, '📅'),
                        React.createElement('div', null,
                            React.createElement('strong', null, isServiceListing
                                ? `Bookable from ${handoffLabel}`
                                : `Reserve now — pickup from ${handoffLabel}`),
                            React.createElement('p', null, isServiceListing
                                ? 'This provider starts taking sessions on that date. You can book now and schedule your first session for then.'
                                : 'Lock this item in today. You meet up and pay on the pickup date; no money changes hands until then.')
                        )
                    ),

                    isReserveListing && !isSellerOwner && window.DormGlideHint && React.createElement(window.DormGlideHint, { hintKey: 'reserve', icon: '📅' },
                        'New: reserve-ahead listings! Sellers list items before they can hand them over (like end-of-semester moves). Reserving is free — it just holds the item for you until pickup day.'
                    ),

                    React.createElement('div', { className: 'product-actions product-actions-priority' },
                        React.createElement('button', {
                            className: 'btn btn-primary btn-large',
                            onClick: handleBuyNow,
                            disabled: listingStatus === 'sold' || isSellerOwner || isRequestingPurchase || isRequestAlreadySent
                        },
                            React.createElement('i', { className: isRequestingPurchase ? 'fas fa-spinner fa-spin' : 'fa-solid fa-bag-shopping' }),
                            isRequestingPurchase
                                ? (isServiceListing ? 'Booking...' : (isReserveListing ? 'Reserving...' : 'Sending Request...'))
                                : (isRequestAlreadySent
                                    ? (isServiceListing ? 'Booking Requested' : (isReserveListing ? 'Reserved' : 'Request Sent'))
                                    : (listingStatus === 'sold' && !isServiceListing
                                        ? 'Sold Out'
                                        : (isSellerOwner
                                            ? 'Your Listing'
                                            : (isServiceListing ? 'Book This Service' : (isReserveListing ? 'Reserve This Item' : 'Request Purchase')))))
                        ),
                        React.createElement('button', {
                            className: 'btn btn-secondary btn-large',
                            onClick: handleChatWithSeller
                        },
                            React.createElement('i', { className: 'fa-solid fa-comment' }),
                            'Chat with Seller'
                        ),
                        React.createElement('button', {
                            className: `btn btn-outline icon-btn ${isSaved ? 'saved' : ''}`,
                            title: isSaved ? 'Remove from wishlist' : 'Save to wishlist',
                            'aria-label': isSaved ? 'Remove from wishlist' : 'Save to wishlist',
                            onClick: handleToggleSave
                        },
                            React.createElement('i', { className: isSaved ? 'fa-solid fa-heart' : 'fa-regular fa-heart' })
                        ),
                        isSellerOwner && React.createElement('button', {
                            className: `btn btn-outline ${listingStatus === 'sold' ? '' : 'btn-danger'}`,
                            onClick: () => saveProductStatus(listingStatus === 'sold' ? 'available' : 'sold'),
                            disabled: isSavingStatus
                        },
                            React.createElement('i', { className: isSavingStatus ? 'fas fa-spinner fa-spin' : (listingStatus === 'sold' ? 'fas fa-rotate-left' : 'fas fa-check-circle') }),
                            isSavingStatus
                                ? 'Saving...'
                                : (listingStatus === 'sold' ? 'Mark as Available' : 'Mark as Sold')
                        ),
                        isSellerOwner && React.createElement('button', {
                            className: 'btn btn-danger btn-delete-listing',
                            onClick: handleDeleteListing,
                            disabled: isSavingStatus
                        },
                            React.createElement('i', { className: isSavingStatus ? 'fas fa-spinner fa-spin' : 'fa-solid fa-trash' }),
                            isSavingStatus ? 'Deleting...' : 'Delete Listing'
                        )
                    ),

                    // Guided deal flow: one panel per active deal, both roles.
                    !isSellerOwner && buyerDealRequest && window.DormGlideDealPanel && React.createElement(window.DormGlideDealPanel, {
                        request: buyerDealRequest,
                        product,
                        currentUser,
                        onRefresh: async () => {
                            await refreshPurchaseRequests();
                            await refreshListingState();
                        },
                        onOpenChat: handleChatWithSeller
                    }),
                    myPurchaseRequest?.status === 'declined' && React.createElement('p', { className: 'message-thread-product' },
                        '❌ This request was declined. You can send a new one if the item is still available.'
                    ),
                    isSellerOwner && sellerActiveRequests.map((request) => {
                        const buyer = request?.buyerId ? window.DormGlideAuth?.getUserById?.(request.buyerId) : null;
                        return React.createElement('div', { key: request.id },
                            React.createElement('p', { className: 'deal-buyer-line' },
                                React.createElement('i', { className: 'fas fa-user' }),
                                ` Deal with ${buyer?.name || 'a buyer'}`
                            ),
                            window.DormGlideDealPanel && React.createElement(window.DormGlideDealPanel, {
                                request,
                                product,
                                currentUser,
                                onRefresh: async () => {
                                    await refreshPurchaseRequests();
                                    await refreshListingState();
                                },
                                onOpenChat: () => {
                                    setChatBuyerId(request.buyerId);
                                    setIsChatOpen(true);
                                }
                            })
                        );
                    }),

                    React.createElement('div', { className: 'product-description' },
                        React.createElement('h3', null, 'Description'),
                        React.createElement('p', null, product.description)
                    ),

                    React.createElement('div', { className: 'product-details' },
                        React.createElement('h3', null, 'Details'),
                        React.createElement('div', { className: 'detail-grid' },
                            React.createElement('div', { className: 'detail-item' },
                                React.createElement('i', { className: 'fas fa-map-marker-alt' }),
                                React.createElement('span', null, 'Location: ', product.location)
                            ),
                            React.createElement('div', { className: 'detail-item' },
                                React.createElement('i', { className: 'fas fa-clock' }),
                                React.createElement('span', null, 'Posted: ', timeAgo(product.createdAt))
                            ),
                            React.createElement('div', { className: 'detail-item' },
                                React.createElement('i', { className: 'fas fa-eye' }),
                                React.createElement('span', null, 'Views: ', product.views || 0)
                            ),
                            React.createElement('div', { className: 'detail-item' },
                                React.createElement('i', { className: 'fas fa-handshake' }),
                                React.createElement('span', null,
                                    Array.isArray(product.paymentMethods) && product.paymentMethods.length > 0
                                        ? `Seller accepts: ${product.paymentMethods.join(', ')}`
                                        : 'Payment: agree in chat (Venmo, Zelle, Cash App, cash)'
                                )
                            )
                        )
                    ),

                    // (The old "Deal Timeline" card was removed: the deal panel
                    //  is now the single narration of a deal's progress.)

                    React.createElement('div', { className: 'safety-tips-card' },
                        React.createElement('h3', null,
                            React.createElement('i', { className: 'fas fa-shield-halved' }),
                            'Safety Tips'
                        ),
                        React.createElement('div', { className: 'safety-tips-grid' },
                            safetyTips.map((tip, index) => React.createElement('div', {
                                key: `${tip.icon}-${index}`,
                                className: 'safety-tip-row'
                            },
                                React.createElement('span', { className: `safety-tip-icon ${tip.bubble}` },
                                    React.createElement('i', { className: tip.icon })
                                ),
                                React.createElement('p', null, tip.text)
                            ))
                        )
                    ),

                    React.createElement('div', { className: 'seller-info' },
                        React.createElement('h3', null, 'Seller Information'),
                        React.createElement('div', { className: 'seller-card' },
                            React.createElement('div', { className: 'seller-avatar' },
                                React.createElement('i', { className: 'fas fa-user-circle' })
                            ),
                            React.createElement('div', { className: 'seller-details' },
                                React.createElement('h4', null, product.sellerName),
                                React.createElement('p', null, 'Verified DormGlide student seller'),
                                React.createElement('div', { className: 'seller-rating' },
                                    React.createElement('i', { className: 'fas fa-star' }),
                                    React.createElement('span', null,
                                        sellerRatingSummary.count > 0
                                            ? `${sellerRatingSummary.average} (${sellerRatingSummary.count} review${sellerRatingSummary.count === 1 ? '' : 's'})`
                                            : 'No ratings yet'
                                    )
                                ),
                                currentUser && currentUser.id !== product.sellerId && React.createElement('button', {
                                    className: 'btn btn-outline btn-sm',
                                    onClick: handleRateSeller
                                },
                                    React.createElement('i', { className: 'fas fa-star' }),
                                    ' Rate Seller'
                                )
                            )
                        )
                    ),

                    similarListings.length > 0 && React.createElement('div', { className: 'similar-listings' },
                        React.createElement('h3', null, 'Similar Listings'),
                        React.createElement('div', { className: 'featured-grid' },
                            similarListings.map((listing) => React.createElement(ProductCard, {
                                key: `similar-${listing.id}`,
                                product: listing,
                                currentUser,
                                onProductClick: (listingId) => onNavigate('product-detail', listingId)
                            }))
                        )
                    )
                )
            )
        ),

        isImageModalOpen && React.createElement('div', {
            className: 'image-modal',
            onClick: () => setIsImageModalOpen(false)
        },
            React.createElement('div', { className: 'image-modal-content' },
                React.createElement('button', {
                    className: 'close-modal icon-btn',
                    title: 'Close image preview',
                    'aria-label': 'Close image preview',
                    onClick: () => setIsImageModalOpen(false)
                }, React.createElement('i', { className: 'fa-solid fa-xmark' })),
                React.createElement('img', {
                    src: images[currentImageIndex],
                    alt: product.title
                })
            )
        ),

        isChatOpen && chatParticipant?.id && React.createElement(ChatModal, {
            product,
            currentUser,
            participant: chatParticipant,
            initialDraft: `Hi ${chatParticipant?.name || 'there'}, I want to proceed with this purchase. Is it still available?`,
            dealStatus: (chatBuyerId
                ? sellerActiveRequests.find((request) => request?.buyerId === chatBuyerId)?.status
                : buyerDealRequest?.status) || null,
            dealKind: isServiceListing ? 'booking' : 'purchase',
            onProductUpdate,
            onClose: () => setIsChatOpen(false)
        })
    );
};
