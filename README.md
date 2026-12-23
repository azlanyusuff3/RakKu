# CopLokasi

PWA kamera: ambik gambar, cop latlong, nama kawasan, tarikh/masa, ketepatan GPS dan nota, pastu simpan dalam phone.

- **Android:** Simpan terus ke folder Download.
- **iPhone:** Simpan buka share sheet, pilih "Save Image".
- Nama kawasan daripada OpenStreetMap (Nominatim), perlukan internet. Offline pun latlong tetap dapat dan nama boleh ditaip.
- **Logo:** tekan ikon gear dalam kamera. Logo disimpan dalam phone sahaja, tak dimasukkan dalam repo ni.
- **Gambar asal:** fail `_asal.jpg` tanpa cop disimpan sekali. Boleh tutup dalam tetapan.
- Nota dan nama pegawai diisi dalam tetapan.
- Nama kawasan yang ditaip sendiri ditanda `(ditaip)` atas gambar.
- Tiada backend. Hanya lokasi dihantar ke OpenStreetMap (nama kawasan dan tile mini map); gambar kekal dalam phone.
- Cop ini rujukan, bukan bukti kalis ubah.

Bila keluarkan versi baru, tukar `VERSION` dalam `app.js` dan `CACHE` dalam `sw.js`.

Repo ini dulu RakKu; kod lama masih ada dalam git history.
