import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

import './Supermercados.css';
import Input from '../Input/Input';
import Button from '../Buttons/Button';
import ScannerView from '../BarcodeScanner/ScannerView';
import SupermarketProductItem from './SupermarketProductItem/SupermarketProductItem';
import useBarcodeScanner from '../../hooks/useBarcodeScanner';
import { ArrowLeft, ChevronDown, ScanBarcode, Search } from 'lucide-react';
import { useProductsContext } from '../../context/ProductsContext';
import { useUserListsContext } from '../../context/UserListsContext';
import { subscribeToCategories } from '../../services/firebaseService';
import { resolveProductCategory } from '../../utils/categoryMapping';
import { getDistanceKm } from '../../utils/geo';
import { filterProductsByTerm } from '../../utils/productSearch';
import { showErrorAlert, showQuantityAlert } from '../../Notifications/NotificationsServices';
import { fetchProductByEan, searchProductsByText, BRAND_LABELS, LIVE_SEARCH_BRANDS } from '../../services/supermarketService';
import { BrandGridSkeleton, ProductListSkeleton } from '../Skeleton/Skeleton';


const PRODUCTS_PER_PAGE = 20;

// "123 - AV. SIEMPREVIVA 742", without repeating the id some branches already
// carry at the start of their name.
const getBranchLabel = (branch) => {
  const raw = branch.direccion_sucursal || branch.nombre_sucursal || `Sucursal ${branch.id_sucursal}`;
  const id = String(branch.id_sucursal);
  const name = raw.startsWith(id) ? raw.slice(id.length).replace(/^\s*[-–]?\s*/, '') : raw;
  return name.toUpperCase();
};

const hasDistance = (branch) => Number.isFinite(branch?.distance);

const Supermercados = () => {
  const navigate = useNavigate();
  const [selectedBrand, setSelectedBrand] = useState(null);

  const [selectedBranch, setSelectedBranch] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [productsToDisplay, setProductsToDisplay] = useState([]);

  const lastVisibleProductRef = useRef(null);
  const allLocalProductsLoadedRef = useRef([]);
  const filteredLocalProductsRef = useRef([]);
  const localPaginationIndexRef = useRef(0);
  const isFetchingRef = useRef(false); // Ref para controlar la carga activa de fetchProductsData
  // Búsqueda en vivo en la web del supermercado (en vez de los archivos locales)
  const liveSearchActiveRef = useRef(false);
  const liveSearchOffsetRef = useRef(0);

  const [hasMoreProducts, setHasMoreProducts] = useState(true);
  const [isSearching, setIsSearching] = useState(false);
  const [isLoadingBrands, setIsLoadingBrands] = useState(true);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false); // Estado para la UI
  const [allBrandsFirebase, setAllBrandsFirebase] = useState([]);
  const [availableBranches, setAvailableBranches] = useState([]);
  const [branchSearchTerm, setBranchSearchTerm] = useState('');
  const [isBranchDropdownOpen, setIsBranchDropdownOpen] = useState(false);
  const branchDropdownRef = useRef(null);
  const [isLoadingBranches, setIsLoadingBranches] = useState(false);
  // Se incrementa en cada marca elegida: una respuesta (o un GPS) lento de la
  // marca anterior no debe pisar la selección actual.
  const branchRequestRef = useRef(0);

  const [dataSource, setDataSource] = useState('Firestore');
  const [error, setError] = useState(null);

  // Scanner states
  const [showScanner, setShowScanner] = useState(false);
  const [scannedProducts, setScannedProducts] = useState([]);

  const { addProduct } = useProductsContext();
  const { currentListId } = useUserListsContext();
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    const unsubscribe = subscribeToCategories((loadedCategories) => {
      setCategories(loadedCategories);
    });
    return () => unsubscribe();
  }, []);

  // Cierra el dropdown de sucursal al hacer click afuera o presionar Escape
  useEffect(() => {
    if (!isBranchDropdownOpen) return;

    const handleClickOutside = (e) => {
      if (branchDropdownRef.current && !branchDropdownRef.current.contains(e.target)) {
        setIsBranchDropdownOpen(false);
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') setIsBranchDropdownOpen(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isBranchDropdownOpen]);

  const handleAddProductToUserList = useCallback(async (product) => {
    if (!currentListId) {
      showErrorAlert('No hay una lista seleccionada', 'Elegí o creá una lista desde el menú.');
      return;
    }

    const cantidad = await showQuantityAlert({ productName: product.nombre });
    if (cantidad === null) return;

    // Los productos que vienen de la web traen las categorías de la tienda
    // (no un id nuestro): se mapean igual que al escanear.
    const resolvedCategory = (product.category === undefined && product.categories?.length && selectedBrand)
      ? resolveProductCategory(product.categories, categories, selectedBrand.id.toLowerCase())
      : null;

    const productCatId = product.category;
    const matchedCategory = resolvedCategory ||
      categories.find(cat => cat.id === productCatId) ||
      categories.find(cat => cat.title.toLowerCase() === 'otros') ||
      categories[0] ||
      { id: 0, icon: '🛍️' };

    const productData = {
      nombre: product.nombre,
      valor: product.valor || product.mejor_precio || product.precio,
      precio_original: product.precio,
      promo_leyenda: product.promo1_leyenda,
      supermercado: product.supermercado_marca,
      cantidad,
      category: matchedCategory.id,
      icon: matchedCategory.icon
    };

    addProduct(productData);
  }, [addProduct, categories, currentListId, selectedBrand]);

  useEffect(() => {
    const fetchAllBrands = async () => {
      setIsLoadingBrands(true);
      setError(null);
      try {
        const response = await fetch('/data/supermarkets_list.json');

        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }

        const localBrands = await response.json();

        setAllBrandsFirebase(localBrands.map(brand => ({
          ...brand,
          id: brand.id,
          logo: `/logo_super/logo_${brand.id}.png`,
        })));
        setDataSource('Local (Marcas - Public)');
      } catch (err) {
        console.error("Error loading brands:", err);
        setError('No se pudieron cargar los supermercados. Revisá tu conexión e intentá de nuevo.');
      } finally {
        setIsLoadingBrands(false);
      }
    };
    fetchAllBrands();
  }, []);

  const fetchAndSetBranch = useCallback(async (brand) => {
    const requestId = ++branchRequestRef.current;
    // No setear isLoadingProducts aquí, déjalo para fetchProductsData
    setIsLoadingBranches(true);
    setSelectedBranch(null);
    setAvailableBranches([]);
    allLocalProductsLoadedRef.current = [];
    filteredLocalProductsRef.current = [];
    localPaginationIndexRef.current = 0;
    lastVisibleProductRef.current = null;
    setProductsToDisplay([]);
    setSearchTerm('');
    setBranchSearchTerm(''); // Reset branch search
    setError(null);
    setIsSearching(false);

    let branchToSet = null;

    try {
      const safeBrandId = brand.id.toLowerCase();
      const url = `/data/super/${safeBrandId}.json`;

      const response = await fetch(url);

      if (!response.ok) {
        console.error(`Error al cargar ${url}: ${response.status} ${response.statusText}`);
        throw new Error("Local branch data not found");
      }

      let localBranchesList = await response.json();

      // INTEGRACIÓN GPS: Obtener ubicación y calcular distancias
      try {
        if (navigator.geolocation) {
          const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 });
          });

          const { latitude, longitude } = position.coords;

          // Calcular distancia para cada sucursal y añadirla al objeto
          localBranchesList = localBranchesList.map(branch => {
            let dist = Infinity;
            if (branch.latitud && branch.longitud) {
              dist = getDistanceKm(latitude, longitude, parseFloat(branch.latitud), parseFloat(branch.longitud));
            }
            return { ...branch, distance: dist }; // Añadir propiedad distance
          });

          // ORDENAR sucursales por distancia (menor a mayor)
          localBranchesList.sort((a, b) => a.distance - b.distance);

        } else {
        }
      } catch (gpsError) {
        console.warn("No se pudo obtener la ubicación o el usuario denegó el permiso. Se usará el orden por defecto.", gpsError);
        // Si falla el GPS, iteramos sin ordenar o mantener el orden original, 
        // pero aseguramos que la propiedad distance exista aunque sea null/Infinity para evitar errores UI
        localBranchesList = localBranchesList.map(b => ({ ...b, distance: null }));
      }

      if (requestId !== branchRequestRef.current) return;
      setAvailableBranches(localBranchesList);

      // SELECCIÓN AUTOMÁTICA: Elegir la primera (la más cercana tras ordenar)
      if (localBranchesList.length > 0) {
        branchToSet = localBranchesList[0];
      } else {
        branchToSet = null;
      }

    } catch (err) {
      console.warn("Error fetching specific branch data:", err);
    } finally {
      if (requestId === branchRequestRef.current) {
        setSelectedBranch(branchToSet);
        if (!branchToSet) setError('No pudimos cargar las sucursales de este supermercado. Intentá de nuevo más tarde.');
        setIsLoadingBranches(false);
      }
    }
  }, []);

  const applySearchFilter = useCallback((products, term) => {
    return filterProductsByTerm(products, term, ['nombre', 'marca_producto', 'id']);
  }, []);


  const fetchProductsData = useCallback(async (brandId, branchId, initialLoad = true, searchModeParam = false, searchTermValueParam = '') => {

    // Guardia con useRef para evitar llamadas redundantes asíncronas
    if (isFetchingRef.current) {
      return;
    }

    if (!brandId || !branchId) {
      return;
    }

    // Setear useRef y estado de carga para la UI
    isFetchingRef.current = true;
    setIsLoadingProducts(true);
    setError(null);
    let loadedProductsChunk = [];
    let currentDataSourceUsed = 'Firestore';

    try {
      // Si el supermercado tiene API pública, buscar directamente en su web.
      // Al paginar ("Mostrar más") se sigue en la web solo si la primera
      // página vino de ahí; si la web no respondió, se usan los archivos locales.
      const liveBrandId = brandId.toLowerCase();
      if (searchModeParam && searchTermValueParam && LIVE_SEARCH_BRANDS.includes(liveBrandId)
        && (initialLoad || liveSearchActiveRef.current)) {
        const from = initialLoad ? 0 : liveSearchOffsetRef.current;
        const live = await searchProductsByText(searchTermValueParam, liveBrandId, { from, pageSize: PRODUCTS_PER_PAGE });

        if (live) {
          liveSearchActiveRef.current = true;
          liveSearchOffsetRef.current = from + live.rawCount;
          setHasMoreProducts(live.hasMore);
          setProductsToDisplay(prevProducts => {
            if (initialLoad) return live.products;
            const newIds = new Set(live.products.map(p => p.id));
            return [...prevProducts.filter(p => !newIds.has(p.id)), ...live.products];
          });
          setDataSource(`Web de ${selectedBrand?.nombre || brandId}`);
          return;
        }
        console.warn(`No se pudo consultar la web de ${liveBrandId}; se usan los archivos locales.`);
      }
      liveSearchActiveRef.current = false;

      currentDataSourceUsed = 'Local (Productos - Public)';

      if (initialLoad || (isSearching && filteredLocalProductsRef.current.length === 0) || (!isSearching && allLocalProductsLoadedRef.current.length === 0)) {
        try {
          const jsonUrl = `/data/products/${brandId.toLowerCase()}/${branchId}.json`;

          const response = await fetch(jsonUrl);

          if (!response.ok) {
            throw new Error(`Failed to fetch ${jsonUrl} (Status: ${response.status})`);
          }

          const allBranchProducts = await response.json();

          allLocalProductsLoadedRef.current = allBranchProducts.map(p => ({
            ...p,
            supermercado_marca: selectedBrand?.nombre || brandId.charAt(0).toUpperCase() + brandId.slice(1),
            sucursal_nombre: selectedBranch?.nombre_sucursal || 'Desconocida'
          }));

        } catch (localError) {
          console.error(`Error al cargar productos locales para ${brandId}/${branchId}:`, localError);
          setError(LIVE_SEARCH_BRANDS.includes(liveBrandId)
            ? 'No pudimos consultar los precios en este momento. Intentá de nuevo en unos minutos.'
            : 'No hay precios disponibles para esta sucursal. Probá con otra.');
          allLocalProductsLoadedRef.current = [];
          setHasMoreProducts(false);
          isFetchingRef.current = false;
          setIsLoadingProducts(false);
          return;
        }
      }

      let productsToWorkWith;
      if (searchModeParam && searchTermValueParam) {
        if (initialLoad) {
          productsToWorkWith = applySearchFilter(allLocalProductsLoadedRef.current, searchTermValueParam);
          filteredLocalProductsRef.current = productsToWorkWith;
          localPaginationIndexRef.current = 0;
        } else {
          productsToWorkWith = filteredLocalProductsRef.current;
        }
      } else {
        productsToWorkWith = allLocalProductsLoadedRef.current;
        filteredLocalProductsRef.current = [];
        if (initialLoad) {
          localPaginationIndexRef.current = 0;
        }
      }

      const startIndex = localPaginationIndexRef.current;
      const endIndex = startIndex + PRODUCTS_PER_PAGE;
      loadedProductsChunk = productsToWorkWith.slice(startIndex, endIndex);

      localPaginationIndexRef.current = endIndex;

      setHasMoreProducts(endIndex < productsToWorkWith.length);

      setProductsToDisplay(prevProducts => {
        let newProducts;
        if (initialLoad) {
          newProducts = loadedProductsChunk;
        } else {
          const newProductIds = new Set(loadedProductsChunk.map(p => p.id));
          const filteredPrevProducts = prevProducts.filter(p => !newProductIds.has(p.id));
          newProducts = [...filteredPrevProducts, ...loadedProductsChunk];
        }
        return newProducts;
      });
      setDataSource(currentDataSourceUsed);

    } catch (error) {
      console.error(`Error general al cargar productos para ${brandId}/${branchId}:`, error);
      setError('No se pudieron cargar los productos. Revisá tu conexión e intentá de nuevo.');
      setProductsToDisplay([]);
      setHasMoreProducts(false);
    } finally {
      isFetchingRef.current = false;
      setIsLoadingProducts(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBrand, selectedBranch, dataSource, applySearchFilter]);

  // Este useEffect para selectedBrand solo debería llamar a fetchAndSetBranch
  useEffect(() => {
    if (selectedBrand) {
      fetchAndSetBranch(selectedBrand);
    } else {
      setSelectedBranch(null);
      setProductsToDisplay([]);
      allLocalProductsLoadedRef.current = [];
      filteredLocalProductsRef.current = [];
      localPaginationIndexRef.current = 0;
      setIsLoadingProducts(false);
      lastVisibleProductRef.current = null;
      setHasMoreProducts(true);
      setIsSearching(false);
      setSearchTerm('');
      setError(null);
    }
  }, [selectedBrand, fetchAndSetBranch]);

  // Este useEffect para selectedBranch solo debería disparar la carga inicial de productos
  useEffect(() => {
    if (selectedBranch && selectedBrand) {
      if (!selectedBranch.id_sucursal) {
        console.warn("Debug - selectedBranch.id_sucursal vacío o inválido. Abortando carga.");
        setError('La sucursal elegida no es válida. Probá con otra.');
        return;
      }

      setError(null);
      // Reiniciar estados relevantes para una nueva selección de sucursal
      setProductsToDisplay([]);
      lastVisibleProductRef.current = null;
      localPaginationIndexRef.current = 0;
      filteredLocalProductsRef.current = [];
      setHasMoreProducts(true);
      setIsSearching(false); // Asegúrate de que no esté en modo búsqueda al cambiar de sucursal
      setSearchTerm(''); // Limpiar término de búsqueda al cambiar de sucursal
      allLocalProductsLoadedRef.current = []; // Limpiar caché de productos locales

      // CAMBIO: NO llamar a fetchProductsData aquí para evitar la carga inicial automática
      // fetchProductsData(selectedBrand.id, selectedBranch.id_sucursal, true, false, '');

    } else if (!selectedBranch && selectedBrand) {
      setProductsToDisplay([]);
      allLocalProductsLoadedRef.current = [];
      filteredLocalProductsRef.current = [];
      localPaginationIndexRef.current = 0;
      setIsLoadingProducts(false);
      lastVisibleProductRef.current = null;
      setHasMoreProducts(true);
      setIsSearching(false);
      setSearchTerm('');
    } else if (!selectedBrand && !selectedBranch) {
      setProductsToDisplay([]);
      allLocalProductsLoadedRef.current = [];
      filteredLocalProductsRef.current = [];
      localPaginationIndexRef.current = 0;
      setIsLoadingProducts(false);
      lastVisibleProductRef.current = null;
      setHasMoreProducts(true);
      setIsSearching(false);
      setSearchTerm('');
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBranch, selectedBrand]); // Eliminada fetchProductsData de las dependencias ya que no se llama directamente

  const handleSelectBrand = (brand) => {
    setSelectedBrand(brand);
  };

  const handleSearch = () => {
    if (!selectedBranch) {
      setProductsToDisplay([]);
      setError('Elegí una sucursal para buscar productos.');
      return;
    }

    const term = searchTerm.trim();
    if (!term) {
      setIsSearching(false);
      setProductsToDisplay([]); // Limpiar y dejar vacío si no hay término
      lastVisibleProductRef.current = null;
      localPaginationIndexRef.current = 0;
      filteredLocalProductsRef.current = [];
      setHasMoreProducts(true);
      setError(null);
      // CAMBIO: No llamar a fetchProductsData, solo limpiar la lista
      return;
    }

    // Antes de iniciar una nueva búsqueda, reiniciamos todos los estados de paginación/productos
    setError(null);
    setIsSearching(true);
    setProductsToDisplay([]);
    lastVisibleProductRef.current = null;
    localPaginationIndexRef.current = 0;
    filteredLocalProductsRef.current = [];
    setHasMoreProducts(true);

    // Disparar la búsqueda con el término actual
    fetchProductsData(selectedBrand.id, selectedBranch.id_sucursal, true, true, term);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      handleSearch();
    }
  };

  const handleLoadMore = () => {
    // CAMBIO: Usar isFetchingRef.current para la guardia más estricta
    if (!isFetchingRef.current && hasMoreProducts && selectedBrand && selectedBranch) {
      fetchProductsData(selectedBrand.id, selectedBranch.id_sucursal, false, isSearching, searchTerm.trim());
    }
  };

  // --- Barcode Scanner Logic ---
  const normalizeCode = (code) => {
    return code.replace(/^0+/, '');
  };

  const onScanSuccess = useCallback((decodedText) => {

    // Stop scanning
    setShowScanner(false);

    const normalizedScannedCode = normalizeCode(decodedText);

    if (!selectedBrand || !selectedBranch) {
      showErrorAlert('Falta elegir la sucursal', 'Elegí un supermercado y una sucursal antes de escanear.');
      return;
    }

    const brandId = selectedBrand.id.toLowerCase();
    const branchId = selectedBranch.id_sucursal || selectedBranch.id;


    const searchProduct = async () => {
      const isLiveSupported = LIVE_SEARCH_BRANDS.includes(brandId);

      // 1. Try real-time API lookup first (with caching) if the selected brand supports live API
      if (isLiveSupported) {
        try {
          const apiProduct = await fetchProductByEan(decodedText, brandId);
          if (apiProduct) {
            const resolvedCat = resolveProductCategory(apiProduct.categories, categories, brandId);
            const brandLabel = BRAND_LABELS[brandId];
            const result = {
              id: `${apiProduct.ean}-${apiProduct.productId || '0'}`,
              nombre: apiProduct.nombre,
              precio: apiProduct.precio_original || apiProduct.valor,
              precio_oferta: apiProduct.precio_original ? apiProduct.valor : null,
              mejor_precio: apiProduct.valor,
              // La API solo devuelve productos con una oferta activa; sin esto la
              // tarjeta decía "Sin stock" y no dejaba agregarlo a la lista.
              stock: true,
              mejor_precio_tipo: apiProduct.precio_original ? 'Descuento' : 'Precio Regular',
              promo1_leyenda: apiProduct.promo_leyenda || '',
              supermercado_marca: brandLabel,
              sucursal_nombre: selectedBranch.nombre_sucursal || `${brandLabel} Online`,
              imagen_url: apiProduct.imageUrl,
              category: resolvedCat.id,
              icon: resolvedCat.icon
            };
            setScannedProducts([result]);
            return;
          }
        } catch (err) {
          console.warn(`Error querying ${brandId} API, falling back to local files:`, err);
        }
      }

      // 2. Fallback to local branch JSON file
      try {
        const response = await fetch(`/data/products/${brandId}/${branchId}.json`);
        if (!response.ok) {
          throw new Error('No se encontró el archivo de la sucursal');
        }
        const products = await response.json();
        const found = products.find(p => {
          const idParts = (p.id || '').split('-');
          if (idParts.length > 0) {
            const idCodePart = idParts[0];
            return normalizeCode(idCodePart) === normalizedScannedCode;
          }
          return false;
        });

        if (found) {
          const result = {
            ...found,
            supermercado_marca: selectedBrand.nombre || brandId.charAt(0).toUpperCase() + brandId.slice(1),
            sucursal_nombre: selectedBranch.nombre_sucursal || 'Sucursal Actual'
          };
          setScannedProducts([result]);
        } else {
          showErrorAlert('Producto no encontrado', `No hay información para el código ${decodedText} en esta sucursal.`);
          setScannedProducts([]);
        }
      } catch (e) {
        console.error("Error buscando producto escaneado:", e);
        showErrorAlert('Producto no encontrado', `No pudimos encontrar el código ${decodedText} en esta sucursal.`);
        setScannedProducts([]);
      }
    };

    searchProduct();
  }, [selectedBrand, selectedBranch, categories]);

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const html5QrCode = scannerRef.current;
    if (!html5QrCode) return;

    try {
      // Stop camera if running to free up the UI element for the image
      try {
        await html5QrCode.stop();
        html5QrCode.clear();
      } catch (err) {
      }

      const decodedText = await html5QrCode.scanFileV2(file, true);
      onScanSuccess(decodedText.decodedText, decodedText);
    } catch (err) {
      console.error("Error scanning file:", err);
      showErrorAlert('No se detectó el código', 'No se pudo detectar un código de barras en la imagen. Probá con una más nítida.');
    }
  };

  const scannerRef = useBarcodeScanner(showScanner, onScanSuccess, (err) => {
    console.error("Error starting scanner:", err);
    let userMsg = 'Cerrá otras apps que la estén usando e intentá de nuevo.';

    if (err.name === 'NotReadableError' || err.message?.includes('NotReadableError')) {
      userMsg = "La cámara parece estar en uso por otra aplicación (Zoom, Meet, etc.) o hay un fallo de hardware. Cerrá otras apps y recargá.";
    } else if (err.name === 'NotAllowedError' || err.message?.includes('Permission denied')) {
      userMsg = "Permiso denegado. Habilitá el acceso a la cámara en el navegador.";
    } else if (err.name === 'NotFoundError') {
      userMsg = "No se encontró ninguna cámara.";
    }

    showErrorAlert('No se pudo iniciar la cámara', userMsg);
    setShowScanner(false);
  });

  const handleCloseScanner = () => {
    setShowScanner(false);
    setScannedProducts([]);
  };

  const groupedProductsByBrand = useMemo(() => {
    const groups = new Map();
    productsToDisplay.forEach(product => {
      // Usar 'marca_producto' si existe, de lo contrario un valor por defecto
      const groupKey = product.marca_producto || 'Sin Marca';
      if (!groups.has(groupKey)) {
        groups.set(groupKey, []);
      }
      groups.get(groupKey).push(product);
    });
    return Array.from(groups.entries());
  }, [productsToDisplay]);

  return (
    <div className="supermercados-container">
      <div className="page-header">
        <Button
          onClick={() => navigate('/')}
          variant="secondary"
          className="back-button-circle"
          title="Volver a mi lista"
        >
          <ArrowLeft size={20} strokeWidth={2.5} />
        </Button>
        <h2>Supermercados</h2>
      </div>

      {/* Scanner Modal */}
      {showScanner && (
        <ScannerView>
          <Button onClick={handleCloseScanner} variant="secondary">
            Cerrar escáner
          </Button>
          <input
            type="file"
            accept="image/*"
            onChange={handleFileUpload}
            style={{ display: 'none' }}
            id="scanner-file-input"
          />
          <Button
            onClick={() => document.getElementById('scanner-file-input').click()}
            variant="secondary"
          >
            Subir imagen
          </Button>
        </ScannerView>
      )}

      {/* Scanned Results Modal/Overlay */}
      {scannedProducts.length > 0 && !showScanner && (
        <div className="scanner-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="scan-results-title">
          <div className="scanner-modal-content">
            <h3 id="scan-results-title">Producto encontrado</h3>
            <div className="scanned-products-list">
              {scannedProducts.map((product, index) => (
                <div key={index} className="scanned-product-item">
                  <h4>{product.supermercado_marca}</h4>
                  <SupermarketProductItem
                    product={product}
                    onAddToList={handleAddProductToUserList}
                  />
                </div>
              ))}
            </div>
            <Button onClick={() => setScannedProducts([])} variant="secondary">
              Cerrar
            </Button>
          </div>
        </div>
      )}

      <div className="supermarket-slider-wrapper">
        <h3>Elegí un supermercado</h3>
        {isLoadingBrands ? (
          <BrandGridSkeleton count={6} />
        ) : (
          <div className="supermarket-slider">
            {allBrandsFirebase.length > 0 ? (
              allBrandsFirebase.map(brand => (
                <button
                  type="button"
                  key={brand.id}
                  aria-pressed={selectedBrand?.id === brand.id}
                  className={`supermarket-card ${selectedBrand && selectedBrand.id === brand.id ? 'active' : ''}`}
                  onClick={() => handleSelectBrand(brand)}
                >
                  {brand.logo ? (
                    <img src={brand.logo} alt="" className="supermarket-logo" />
                  ) : (
                    <div className="supermarket-logo-placeholder">{brand.nombre.charAt(0).toUpperCase()}</div>
                  )}
                  <span className="supermarket-name">{brand.nombre}</span>
                </button>
              ))
            ) : (
              <p className="no-data-message">No se encontraron marcas de supermercados.</p>
            )}
          </div>
        )}
      </div>

      <div className="supermercados-content">
        <div className="supermercados-list">
          {selectedBrand ? (
            <>
              <div className="branch-selector-container">
                <h3>Precios en {selectedBrand.nombre}</h3>

                {isLoadingBranches && (
                  <p className="live-search-note" role="status">Buscando la sucursal más cercana...</p>
                )}

                {availableBranches.length > 0 && (
                  <div>

                    <div className="custom-dropdown-container" ref={branchDropdownRef}>
                      <span id="branch-select-label" className="branch-select-label">Sucursal</span>
                      <button
                        type="button"
                        className="dropdown-trigger"
                        aria-haspopup="listbox"
                        aria-expanded={isBranchDropdownOpen}
                        aria-labelledby="branch-select-label branch-select-value"
                        onClick={() => setIsBranchDropdownOpen(!isBranchDropdownOpen)}
                      >
                        <span id="branch-select-value">
                          {selectedBranch
                            ? `${selectedBranch.id_sucursal} - ${getBranchLabel(selectedBranch)}${hasDistance(selectedBranch) ? ` (${selectedBranch.distance.toFixed(1)} km)` : ''}`
                            : 'Elegí una sucursal...'}
                        </span>
                        <ChevronDown size={18} aria-hidden="true" />
                      </button>

                      {isBranchDropdownOpen && (
                        <div className="dropdown-menu">
                          <div className="dropdown-search-container">
                            <input
                              autoFocus
                              className="dropdown-search-input"
                              placeholder="Buscar sucursal..."
                              aria-label="Buscar sucursal"
                              value={branchSearchTerm}
                              onChange={(e) => setBranchSearchTerm(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>
                          <div className="dropdown-list" role="listbox" aria-label="Sucursales">
                            {availableBranches
                              .filter(branch => {
                                if (!branchSearchTerm) return true;
                                const search = branchSearchTerm.toLowerCase();
                                const text = `${branch.id_sucursal} ${branch.direccion_sucursal || ''} ${branch.nombre_sucursal || ''}`.toLowerCase();
                                return text.includes(search);
                              })
                              .map((branch) => {
                                return (
                                  <div
                                    key={branch.id_sucursal}
                                    className="dropdown-item"
                                    role="option"
                                    aria-selected={selectedBranch?.id_sucursal === branch.id_sucursal}
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' || e.key === ' ') {
                                        e.preventDefault();
                                        setSelectedBranch(branch);
                                        setIsBranchDropdownOpen(false);
                                        setBranchSearchTerm('');
                                      }
                                    }}
                                    onClick={() => {
                                      setSelectedBranch(branch);
                                      setIsBranchDropdownOpen(false);
                                      setBranchSearchTerm('');
                                    }}
                                  >
                                    <strong>{branch.id_sucursal}</strong> - {getBranchLabel(branch)}
                                    {hasDistance(branch) && (
                                      <span className="dropdown-item-distance">{branch.distance.toFixed(1)} km</span>
                                    )}
                                  </div>
                                );
                              })}
                            {availableBranches.filter(branch => {
                              if (!branchSearchTerm) return true;
                              const search = branchSearchTerm.toLowerCase();
                              const text = `${branch.id_sucursal} ${branch.direccion_sucursal || ''} ${branch.nombre_sucursal || ''}`.toLowerCase();
                              return text.includes(search);
                            }).length === 0 && (
                                <div className="dropdown-empty">
                                  No encontramos esa sucursal
                                </div>
                              )}
                          </div>
                        </div>
                      )}
                    </div>

                  </div>
                )}
              </div>

              {error && <p className="supermercados-error" role="alert">{error}</p>}

              {LIVE_SEARCH_BRANDS.includes(selectedBrand.id.toLowerCase()) && (
                <p className="live-search-note">
                  La búsqueda se hace en la web de {selectedBrand.nombre}, con los precios online.
                </p>
              )}

              <div className="product-search-bar">
                <Input
                  id="busquedaSuper"
                  name="busquedaSuper"
                  type="search"
                  enterKeyHint="search"
                  autoComplete="off"
                  aria-label="Buscar producto"
                  placeholder="Buscar producto..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={!selectedBranch || isLoadingProducts}
                />
                <div className="product-search-bar-actions">
                  <Button
                    onClick={handleSearch}
                    variant="primary"
                    icon={<Search size={18} />}
                    disabled={!selectedBranch || isLoadingProducts || !searchTerm.trim()}
                  >
                    Buscar
                  </Button>
                  <Button
                    onClick={() => setShowScanner(true)}
                    variant="secondary"
                    icon={<ScanBarcode size={18} />}
                    disabled={!selectedBranch}
                  >
                    Escanear
                  </Button>
                  {isSearching && (
                    <Button
                      onClick={() => {
                        setSearchTerm('');
                        setIsSearching(false);
                        setProductsToDisplay([]);
                        lastVisibleProductRef.current = null;
                        localPaginationIndexRef.current = 0;
                        filteredLocalProductsRef.current = [];
                        setHasMoreProducts(true);
                      }}
                      variant="secondary"
                    >
                      Limpiar
                    </Button>
                  )}
                </div>
              </div>

              {isLoadingProducts && productsToDisplay.length === 0 ? (
                <ProductListSkeleton rows={4} />
              ) : (
                groupedProductsByBrand.length > 0 ? (
                  <div className="product-categories-wrapper">
                    {groupedProductsByBrand.map(([brandName, products]) => (
                      <div key={brandName} className="product-category-group">
                        <h4 className="category-title">{brandName}</h4>
                        <div className="product-cards-wrapper">
                          {products.map(product => (
                            <SupermarketProductItem
                              key={product.id}
                              product={product}
                              onAddToList={handleAddProductToUserList}
                            />
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  isSearching && searchTerm.trim() !== '' && selectedBranch && !error ? (
                    <p className="supermercados-message">
                      No encontramos productos para "{searchTerm.trim()}" {liveSearchActiveRef.current ? `en la web de ${selectedBrand.nombre}` : 'en esta sucursal'}.
                    </p>
                  ) : (
                    selectedBranch && !error && (
                      <p className="supermercados-message">Buscá o escaneá un producto para ver su precio.</p>
                    )
                  )
                )
              )}

              {hasMoreProducts && productsToDisplay.length > 0 && (
                <Button
                  onClick={handleLoadMore}
                  disabled={isLoadingProducts}
                  variant="secondary"
                  className="load-more-button"
                >
                  {isLoadingProducts ? 'Cargando...' : 'Mostrar más productos'}
                </Button>
              )}
              {!hasMoreProducts && productsToDisplay.length > 0 && !isLoadingProducts && (
                <p className="no-more-products-message">No hay más resultados.</p>
              )}
            </>
          ) : (
            <p className="supermercados-message">{error || 'Elegí un supermercado para ver sus precios.'}</p>
          )}
        </div>
      </div>
    </div>
  );
};

export default Supermercados;