FROM wordpress:php8.2-apache

RUN a2enmod rewrite proxy proxy_http proxy_wstunnel headers

COPY ./apache-pantry-proxy.conf /etc/apache2/conf-available/pantry-proxy.conf
RUN a2enconf pantry-proxy

COPY ./apache-uhub-proxy.conf /etc/apache2/conf-available/uhub-proxy.conf
RUN a2enconf uhub-proxy

COPY ./wp-content/themes/astra-child /opt/uminion-assets/wp-content/themes/astra-child

COPY ./includes/pantry-finder/dist /opt/uminion-assets/pantry-finder/dist

COPY ./includes/uhub/dist /opt/uminion-assets/uhub/dist

COPY ./includes/uhub/public/EmojisForUminionWebsite /opt/uminion-assets/EmojisForUminionWebsite
# Quest 44: small WebP web versions of the store images, served at /includesUserPictures/ (originals stay in /StoreProductsAndImagery).
COPY ./includesUserPictures /opt/uminion-assets/includesUserPictures
COPY ./includes/uhub/public/defaultUminionUassets /opt/uminion-assets/defaultUminionUassets
COPY ./scripts/start-wordpress.sh /usr/local/bin/start-uminion-wordpress
RUN sed -i 's/\r$//' /usr/local/bin/start-uminion-wordpress \
    && chmod +x /usr/local/bin/start-uminion-wordpress
ENTRYPOINT ["start-uminion-wordpress"]
CMD ["apache2-foreground"]
