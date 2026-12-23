# CopLokasi

PWA kamera: ambik gambar, cop latlong, nama kawasan, tarikh/masa, ketepatan GPS dan nota, pastu simpan dalam phone.

- **Android:** Simpan terus ke folder Download.
- **iPhone:** Simpan buka share sheet, pilih "Save Image".
- Nama kawasan daripada OpenStreetMap (Nominatim), perlukan internet. Offline pun latlong tetap dapat dan nama boleh ditaip.
- Tiada backend. Hanya latlong dihantar ke OpenStreetMap; gambar kekal dalam phone.
- Cop ini rujukan, bukan bukti kalis ubah.

Bila keluarkan versi baru, tukar `VERSION` dalam `app.js` dan `CACHE` dalam `sw.js`.

Repo ini dulu RakKu; kod lama masih ada dalam git history.
