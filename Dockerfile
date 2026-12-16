FROM wordpress:php8.2-apache

RUN a2enmod rewrite proxy proxy_http proxy_wstunnel headers

COPY ./apache-pantry-proxy.conf /etc/apache2/conf-available/pantry-proxy.conf
RUN a2enconf pantry-proxy

COPY ./apache-uhub-proxy.conf /etc/apache2/conf-available/uhub-proxy.conf
RUN a2enconf uhub-proxy

# README 21.015 (V3.06): request size limits, security headers, blocked secret files and old /includes/*.php endpoints.
COPY ./apache-uminion-security.conf /etc/apache2/conf-available/uminion-security.conf
RUN a2enconf uminion-security

# README 21.015 (V3.06, Quest 41): keep a copy of Astra, WooCommerce and the Stripe gateway inside the image. They are put
# into wp-content only when missing there (start-wordpress.sh). A failed download never stops the build.
COPY ./scripts/fetch-wordpress-extensions.sh /usr/local/bin/fetch-uminion-wordpress-extensions
RUN sed -i 's/\r$//' /usr/local/bin/fetch-uminion-wordpress-extensions \
    && chmod +x /usr/local/bin/fetch-uminion-wordpress-extensions \
    && fetch-uminion-wordpress-extensions

COPY ./wp-content/themes/astra-child /opt/uminion-assets/wp-content/themes/astra-child

COPY ./includes/pantry-finder/dist /opt/uminion-assets/pantry-finder/dist

COPY ./includes/uhub/dist /opt/uminion-assets/uhub/dist

COPY ./includes/uhub/public/EmojisForUminionWebsite /opt/uminion-assets/EmojisForUminionWebsite
# Quest 44: small WebP web versions of the store images, served at /includesUserPictures/ (originals stay in /StoreProductsAndImagery).
COPY ./includesUserPictures /opt/uminion-assets/includesUserPictures
COPY ./includes/uhub/public/defaultUminionUassets /opt/uminion-assets/defaultUminionUassets
# README 21.017 (V3.06): install-as-app files at the site root (manifest, service worker, icons, offline page,
# privacy policy and delete-account pages for the app stores).
COPY ./app-web /opt/uminion-assets/
COPY ./scripts/start-wordpress.sh /usr/local/bin/start-uminion-wordpress
RUN sed -i 's/\r$//' /usr/local/bin/start-uminion-wordpress \
    && chmod +x /usr/local/bin/start-uminion-wordpress
ENTRYPOINT ["start-uminion-wordpress"]
CMD ["apache2-foreground"]
