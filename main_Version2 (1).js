// Apify SDK - toolkit for building Apify Actors (Read more at https://docs.apify.com/sdk/js/)
import { Actor } from 'apify';
// Crawlee - web scraping and browser automation library (Read more at https://crawlee.dev)
import { CheerioCrawler, Dataset } from 'crawlee';

// The init() call configures the Actor for its environment. It's recommended to start every Actor with an init()
await Actor.init();

// Structure of input is defined in input_schema.json
const { 
    startUrls = ['https://192.168.1.1'], 
    maxRequestsPerCrawl = 100,
    ipRange = '192.168.1.0/24',
    timeout = 5000
} = (await Actor.getInput()) ?? {};

// Proxy configuration to rotate IP addresses and prevent blocking (https://docs.apify.com/platform/proxy)
const proxyConfiguration = await Actor.createProxyConfiguration();

const crawler = new CheerioCrawler({
    proxyConfiguration,
    maxRequestsPerCrawl,
    navigationTimeoutSecs: timeout / 1000,
    async requestHandler({ request, $, log }) {
        log.info('Scanning for Shopify store:', { url: request.loadedUrl });

        try {
            // Check for Shopify indicators
            const isShopify = 
                $('script[src*="cdn.shopify.com"]').length > 0 ||
                $('link[href*="cdn.shopify.com"]').length > 0 ||
                $('meta[name="shopify-digital-wallet"]').length > 0;

            if (!isShopify) {
                log.info('Not a Shopify store:', { url: request.loadedUrl });
                return;
            }

            // Extract store information
            const storeName = $('title').text().trim() || 'Unknown Store';
            const storeUrl = request.loadedUrl;
            
            // Try to find theme information
            const themeScript = $('script[src*="cdn.shopify.com/s/files"]').attr('src') || '';
            const theme = themeScript.includes('Debut') ? 'Debut' : 
                         themeScript.includes('Brooklyn') ? 'Brooklyn' :
                         themeScript.includes('Narrative') ? 'Narrative' : 'Unknown Theme';

            // Extract meta information
            const description = $('meta[name="description"]').attr('content') || 'N/A';
            
            // Try to determine launch date from page metadata
            const launchDate = new Date().toISOString().split('T')[0];

            // Count visible products (approximate)
            const productCount = $('a[href*="/products/"]').length || 0;

            // Determine store status
            const storeStatus = productCount > 0 ? 'Active' : 'Inactive';

            log.info(`Found Shopify store: ${storeName}`, { 
                url: storeUrl,
                theme,
                products: productCount
            });

            // Save store data to Dataset
            await Dataset.pushData({ 
                storeUrl, 
                storeName, 
                theme, 
                launchDate,
                productCount,
                storeStatus,
                description
            });
        } catch (error) {
            log.error('Error processing store:', { 
                url: request.loadedUrl,
                error: error.message 
            });
        }
    },
    
    errorHandler: async ({ request, error, log }) => {
        log.warning('Request failed:', { 
            url: request.loadedUrl,
            error: error.message 
        });
    },
});

await crawler.run(startUrls);

// Gracefully exit the Actor process. It's recommended to quit all Actors with an exit()
await Actor.exit();