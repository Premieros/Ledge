# Ledge retail workspace

Independent implementation of the publicly observable Ledge demo workflows. No vendor source code, template assets, or live customer records are included.

Static app: serve the repository root with `python3 -m http.server 8000` and open `http://localhost:8000/#orders`. No package installation is needed. Run `node --test` for domain tests.

- Overview, register, orders, stock, purchasing, reports, and settings.
- Demo data persisted in this browser, with CSV and JSON export. The live switch simulates online orders locally.
- Cash/Card checkout, supplier sending and refunds record demo entries only. There is no payment gateway, delivery provider, supplier email, cloud database, accounts or multi-device synchronization. Do not rely on this app as the only copy of operational data.
- Product artwork uses Unicode icons or locally uploaded images. Charts, sample data and mobile layout are independent recreations, not exact copies.
