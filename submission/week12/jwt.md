# Week 12 – Login dan Proteksi API dengan JWT

| | |
|---|---|
| **Nama** | Miftah Fauzi |
| **NIM** | 2411500511 |
| **Mata Kuliah** | Pemrograman Java Web dan Enterprise (PG191) |
| **Repository** | https://github.com/facy3/spring-catalog-api |

## Bukti Praktik

| No | Bukti | File |
|----|-------|------|
| 1 | Postman `GET /api/products` tanpa token → `401 Unauthorized` | [01-get-products-tanpa-token-401.png](01-get-products-tanpa-token-401.png) |
| 2 | Postman `POST /api/auth/login` berhasil → `200 OK` + token | [02-login-berhasil-200.png](02-login-berhasil-200.png) |
| 3 | Postman `GET /api/products` dengan Bearer token → `200 OK` | [03-get-products-bearer-token-200.png](03-get-products-bearer-token-200.png) |
| 4 | Browser setelah login berhasil, halaman katalog tampil | [04-browser-login-katalog.png](04-browser-login-katalog.png) |

---

## Question 1: Mengapa JWT lebih baik daripada session-based authentication?

Untuk REST API seperti katalog ini, JWT lebih cocok karena sifatnya **stateless**:

- **Server tidak perlu menyimpan sesi.** Pada session-based auth, server menyimpan data sesi (di memori atau database) dan browser hanya membawa session ID lewat cookie. Pada JWT, semua informasi yang dibutuhkan (username/subject, waktu terbit, waktu kedaluwarsa) ada di dalam token itu sendiri dan dilindungi tanda tangan digital (HS256). Server cukup memverifikasi signature dan expiry, tanpa lookup ke penyimpanan sesi.
- **Mudah di-scale.** Karena tidak ada state sesi, request bisa ditangani oleh instance server mana pun selama memakai secret key yang sama. Tidak perlu *sticky session* atau session store bersama (misalnya Redis).
- **Cocok untuk frontend terpisah dan banyak jenis klien.** Frontend kita berjalan di origin lain (`localhost:5500`) dan memanggil API di `localhost:8081`. Token cukup dikirim lewat header `Authorization: Bearer <token>`, sehingga cara yang sama bisa dipakai oleh browser, aplikasi mobile, maupun Postman, tanpa bergantung pada cookie.
- **Tidak rentan CSRF secara default**, karena token tidak dikirim otomatis oleh browser seperti cookie. Itu sebabnya CSRF bisa dinonaktifkan di `SecurityConfig`.

Namun JWT tidak selalu "lebih baik" dalam segala hal. Kekurangannya: token sulit dicabut sebelum kedaluwarsa (lihat Question 5), ukurannya lebih besar dari session ID, dan jika disimpan di `localStorage` rentan dicuri lewat XSS. Jadi JWT unggul untuk API stateless yang terdistribusi, sedangkan session tetap praktis untuk aplikasi web monolitik yang butuh logout/revoke instan.

## Question 2: Mengapa secret key harus disimpan di environment variable, bukan di application.properties?

- **`application.properties` ikut ter-commit ke Git.** Kalau secret ditulis di sana, siapa pun yang bisa melihat repository (termasuk repository publik di GitHub) akan mengetahuinya, dan secret tetap tersimpan di riwayat commit walaupun nanti dihapus.
- **Siapa pun yang memegang secret bisa memalsukan token.** JWT HS256 ditandatangani dengan secret tersebut. Jika bocor, penyerang bisa membuat token dengan subject `admin` dan expiry sesukanya, lalu backend akan menganggapnya valid. Seluruh proteksi API menjadi tidak berarti.
- **Memisahkan konfigurasi dari kode.** Dengan `app.jwt.secret=${JWT_SECRET}`, kode yang sama bisa dipakai di laptop developer, staging, dan production dengan secret yang berbeda-beda, tanpa mengubah file sumber. Secret juga bisa dirotasi tanpa commit baru.
- **Base64 bukan enkripsi.** Secret yang di-encode Base64 tetap bisa dibaca siapa saja, jadi encoding tidak menggantikan kebutuhan untuk merahasiakannya.

Pada lab ini secret dibuat dari 32 byte acak, di-encode Base64, lalu disimpan sebagai environment variable `JWT_SECRET`. Di production, sebaiknya disimpan di secret manager (misalnya Vault atau AWS Secrets Manager).

## Question 3: Mengapa JwtAuthenticationFilter harus berjalan sebelum UsernamePasswordAuthenticationFilter?

Spring Security memproses request melalui rantai filter secara berurutan, dan keputusan otorisasi (`/api/products/**` harus `authenticated()`) dibuat di akhir rantai berdasarkan isi `SecurityContext`.

- `JwtAuthenticationFilter` bertugas membaca header `Authorization: Bearer <token>`, memvalidasi token, lalu mengisi `SecurityContextHolder` dengan objek `Authentication` berisi username.
- Filter ini harus berjalan **lebih awal** agar identitas user sudah tersedia sebelum filter-filter autentikasi bawaan dan pemeriksaan otorisasi berjalan. Jika dipasang terlambat (setelah otorisasi), request akan dianggap anonim dan langsung ditolak dengan `401`, walaupun token yang dikirim valid.
- `UsernamePasswordAuthenticationFilter` adalah filter standar untuk login berbasis form (username/password). Memasang filter JWT sebelumnya (`addFilterBefore(jwtAuthenticationFilter, UsernamePasswordAuthenticationFilter.class)`) adalah titik acuan yang umum: request yang sudah membawa token dianggap terautentikasi sejak awal, sehingga mekanisme login lain tidak perlu dijalankan. Pada konfigurasi ini, `formLogin` dan `httpBasic` juga dinonaktifkan karena API sepenuhnya memakai token.

## Question 4: Mengapa endpoint `/api/auth/**` harus public, sedangkan `/api/products/**` harus authenticated?

- **`/api/auth/**` harus public karena di sinilah user mendapatkan token.** User yang belum login tentu belum punya token. Jika endpoint login juga mewajibkan token, terjadi *chicken-and-egg problem*: untuk mendapat token harus login, tetapi untuk login harus punya token. Akibatnya tidak ada yang bisa masuk. Keamanan endpoint ini dijaga oleh pemeriksaan username dan password di `AuthController`.
- **`/api/products/**` harus authenticated karena berisi data dan operasi yang dilindungi.** GET, POST, PUT, dan DELETE produk hanya boleh dilakukan oleh user yang sudah terbukti identitasnya. Tanpa proteksi, siapa pun yang mengetahui URL API bisa membaca, menambah, mengubah, atau menghapus data katalog, misalnya cukup lewat Postman atau curl tanpa melalui frontend.

Prinsipnya adalah **least privilege**: buka seminimal mungkin (hanya pintu masuk/login) dan lindungi semua resource lain. Selain itu, request `OPTIONS` (CORS preflight) juga diizinkan, karena browser mengirim preflight tanpa header Authorization sebelum request sebenarnya.

## Question 5: Mengapa token yang sudah dikirim dari browser masih valid setelah logout di frontend?

Karena JWT bersifat **stateless** dan logout di frontend hanya **menghapus salinan token di browser**:

```js
function logout() {
    localStorage.removeItem('jwtToken');
    window.location.replace('login.html');
}
```

- Backend tidak menyimpan daftar token atau sesi yang aktif. Saat memvalidasi, `JwtUtils` hanya memeriksa **tanda tangan** dan **waktu kedaluwarsa** (24 jam). Server tidak tahu bahwa user sudah menekan tombol logout.
- Jadi jika token tersebut sempat disalin (misalnya dari DevTools, dari Postman, atau dicuri melalui XSS), token itu masih bisa dipakai untuk memanggil `/api/products` sampai waktu `exp`-nya habis.

Cara mengatasinya di sistem nyata:

1. **Masa berlaku access token dibuat pendek** (misalnya 5–15 menit), lalu dikombinasikan dengan **refresh token** yang disimpan di server dan bisa dicabut.
2. **Token blacklist/denylist**: saat logout, ID token (`jti`) disimpan di Redis atau database sampai kedaluwarsa, lalu filter menolak token yang ada di daftar tersebut.
3. **Token versioning**: simpan `tokenVersion` per user di database, lalu naikkan versinya saat logout atau ganti password agar semua token lama menjadi tidak valid.
4. **Rotasi secret key**: membuat semua token tidak valid sekaligus (cara darurat).
