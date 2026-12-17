// The text of the two legal pages, in both languages.
//
// Kept out of src/i18n.js on purpose: that file holds short UI strings and is
// pinned by tests for key parity and placeholder shape, which is the wrong
// tool for paragraph-length prose. The structure here (title, updated, intro,
// sections of { h, p: [...] }) is the same for both languages, so the page
// component never branches on language.

export const LEGAL_UPDATED = { en: "16 November 2026", id: "16 November 2026" };

export const LEGAL_CONTACT = "theonebrewlog@gmail.com";

export const LEGAL = {
  en: {
    privacy: {
      title: "Privacy Policy",
      intro:
        "Brew Log is a coffee brewing journal. This page explains what we store when you use it, why, and what you can do about it. It is written to be read, not to hide behind.",
      sections: [
        {
          h: "Who we are",
          p: [
            "Brew Log is an independent app run by The One Brew Log. For anything in this policy, including requests to delete your data, write to " +
              LEGAL_CONTACT +
              ".",
          ],
        },
        {
          h: "What we store",
          p: [
            "Account: your email address, and the name and profile picture your sign-in provider shares with us when you continue with Google.",
            "Brews you log: the drink, method, equipment, beans, brew parameters, ratings, flavour tags, notes and any photo you attach.",
            "Guest mode: if you log brews without connecting an account, we create an account with no email address and no password so your brews can be saved. That log is reachable only from the browser you used, until you connect Google or email — at which point it becomes a normal account.",
          ],
        },
        {
          h: "Why we use it",
          p: [
            "To show you your own brews, to carry your setup forward from one brew to the next, and to compute the insights you see in the app. Nothing you log is used for advertising, and we do not sell your data.",
          ],
        },
        {
          h: "Where it lives, and who processes it",
          p: [
            "Brews, photos and account records are stored in Supabase, which provides our database, sign-in and file storage.",
            "The app is hosted by Vercel, which also records anonymous page-view counts through its cookieless Web Analytics.",
            "If you sign in with Google, Google handles that sign-in. If you sign in with an email link, our email provider delivers that message.",
            "These processors act on our instructions to run the service; they do not use your brew data for their own purposes.",
          ],
        },
        {
          h: "Cookies and local storage",
          p: [
            "We set no advertising or tracking cookies. Your browser stores a sign-in session token, your language choice, flavour tags you have created yourself, and — if you use the app signed out — the brews kept on this device. You can clear any of these from your browser settings.",
          ],
        },
        {
          h: "Sharing",
          p: [
            "Your brews are private to your account: no other signed-in person can read them. Share cards are rendered on your device and only leave it when you choose to send them. We disclose data only if the law requires it.",
          ],
        },
        {
          h: "How long we keep it",
          p: [
            "Brews stay until you delete them; deleting a brew removes its row and its photo. Account records stay until you ask us to delete the account. Email us from the address you signed in with and we will remove it within 30 days.",
          ],
        },
        {
          h: "Your choices",
          p: [
            "You can see, edit and delete any brew in the app, and export all of them as JSON or CSV at any time. You can ask us for a copy of your account data, ask us to correct it, or ask us to delete it, by writing to " +
              LEGAL_CONTACT +
              ".",
          ],
        },
        {
          h: "Children",
          p: ["Brew Log is not directed at children under 13, and we do not knowingly keep their data."],
        },
        {
          h: "Changes",
          p: [
            "If this policy changes in a way that matters, we will note it in the app before or when the change takes effect. The date at the top is the date of the last change.",
          ],
        },
      ],
    },
    terms: {
      title: "Terms of Use",
      intro:
        "These terms cover your use of Brew Log. By using the app you accept them. If you do not, please do not use it.",
      sections: [
        {
          h: "What Brew Log is",
          p: [
            "A personal journal for the coffee you brew: you record what you did, look back at it, and share it if you want to. It is not a recipe service, a shop, or professional advice.",
          ],
        },
        {
          h: "Your account",
          p: [
            "You sign in with Google or with a one-time email link. Keep access to that account and that inbox secure: whoever can sign in can see your brews. Tell us straight away if you think someone else has access.",
          ],
        },
        {
          h: "Your content",
          p: [
            "What you log and photograph is yours. You give us only the permission we need to store it, process it and show it back to you — nothing more. We do not publish your brews or use your photos in our own marketing without asking you first.",
          ],
        },
        {
          h: "Acceptable use",
          p: [
            "Do not try to reach another person's data, do not probe or overload the service, do not upload anything illegal or harmful, and do not use the app to break the law.",
          ],
        },
        {
          h: "Availability and changes",
          p: [
            "Brew Log is a small, independently run app. It is provided as it is, and functionality may change or be withdrawn. We will give notice in the app of any change that would remove data or a feature you rely on, and you can export your brews at any time.",
          ],
        },
        {
          h: "No warranty",
          p: [
            "The app is provided without warranties of any kind, express or implied, including fitness for a particular purpose. We do not promise that it will be uninterrupted or free of errors.",
          ],
        },
        {
          h: "Limitation of liability",
          p: [
            "To the extent the law allows, The One Brew Log is not liable for indirect or consequential loss, or for loss of data, arising from your use of the app. Nothing here limits liability that cannot be limited by law.",
          ],
        },
        {
          h: "Ending use",
          p: [
            "You can stop using Brew Log at any time and ask us to delete your account. We may suspend an account that is being used to harm the service or other people.",
          ],
        },
        {
          h: "Governing law",
          p: ["These terms are governed by the laws of Indonesia."],
        },
      ],
    },
  },

  id: {
    privacy: {
      title: "Kebijakan Privasi",
      intro:
        "Brew Log adalah catatan seduhan kopi. Halaman ini menjelaskan apa yang kami simpan saat Anda memakainya, untuk apa, dan apa yang bisa Anda lakukan. Ditulis supaya bisa dibaca, bukan untuk bersembunyi di balik kalimat panjang.",
      sections: [
        {
          h: "Siapa kami",
          p: [
            "Brew Log adalah aplikasi mandiri yang dijalankan oleh The One Brew Log. Untuk apa pun dalam kebijakan ini, termasuk permintaan menghapus data Anda, tulis ke " +
              LEGAL_CONTACT +
              ".",
          ],
        },
        {
          h: "Apa yang kami simpan",
          p: [
            "Akun: alamat email Anda, serta nama dan foto profil yang dibagikan penyedia masuk saat Anda memakai Google.",
            "Seduhan yang Anda catat: minuman, metode, peralatan, biji, parameter, penilaian, tag rasa, catatan, dan foto yang Anda lampirkan.",
            "Mode tamu: jika Anda mencatat seduhan tanpa menghubungkan akun, kami membuat akun tanpa alamat email dan tanpa kata sandi agar seduhan dapat disimpan. Log itu hanya bisa dibuka dari peramban yang Anda pakai, sampai Anda menghubungkan Google atau email — setelah itu menjadi akun biasa.",
          ],
        },
        {
          h: "Untuk apa",
          p: [
            "Menampilkan kembali seduhan Anda, meneruskan peralatan dan resep dari satu seduhan ke berikutnya, dan menghitung wawasan di aplikasi. Apa pun yang Anda catat tidak dipakai untuk iklan, dan kami tidak menjual data Anda.",
          ],
        },
        {
          h: "Di mana disimpan, dan siapa pengolahnya",
          p: [
            "Seduhan, foto, dan data akun disimpan di Supabase, yang menyediakan basis data, layanan masuk, dan penyimpanan berkas kami.",
            "Aplikasi ini di-hosting oleh Vercel, yang juga mencatat jumlah kunjungan halaman secara anonim lewat Web Analytics tanpa cookie.",
            "Jika Anda masuk dengan Google, Google yang menangani proses masuk itu. Jika Anda masuk dengan tautan email, penyedia email kami yang mengantarkan pesannya.",
            "Para pengolah ini bekerja atas instruksi kami untuk menjalankan layanan; mereka tidak memakai data seduhan Anda untuk kepentingan sendiri.",
          ],
        },
        {
          h: "Cookie dan penyimpanan lokal",
          p: [
            "Kami tidak memasang cookie iklan atau pelacakan. Peramban Anda menyimpan token sesi masuk, pilihan bahasa, tag rasa yang Anda buat sendiri, dan — jika Anda memakai aplikasi tanpa masuk — seduhan yang tersimpan di perangkat ini. Semuanya bisa dihapus dari pengaturan peramban.",
          ],
        },
        {
          h: "Berbagi",
          p: [
            "Seduhan Anda bersifat pribadi: tidak ada pengguna lain yang bisa membacanya. Kartu bagikan dibuat di perangkat Anda dan hanya keluar kalau Anda sendiri yang mengirimnya. Kami membuka data hanya jika hukum mewajibkan.",
          ],
        },
        {
          h: "Berapa lama disimpan",
          p: [
            "Seduhan disimpan sampai Anda menghapusnya; menghapus seduhan menghapus barisnya dan fotonya. Data akun disimpan sampai Anda meminta penghapusan. Kirim email dari alamat yang Anda pakai untuk masuk dan kami akan menghapusnya dalam 30 hari.",
          ],
        },
        {
          h: "Pilihan Anda",
          p: [
            "Anda bisa melihat, mengubah, dan menghapus seduhan mana pun di aplikasi, serta mengekspor semuanya sebagai JSON atau CSV kapan saja. Anda bisa meminta salinan data akun, minta diperbaiki, atau minta dihapus, dengan menulis ke " +
              LEGAL_CONTACT +
              ".",
          ],
        },
        {
          h: "Anak-anak",
          p: ["Brew Log tidak ditujukan untuk anak di bawah 13 tahun, dan kami tidak dengan sengaja menyimpan data mereka."],
        },
        {
          h: "Perubahan",
          p: [
            "Jika kebijakan ini berubah secara berarti, kami akan mencatatnya di aplikasi sebelum atau saat perubahan berlaku. Tanggal di atas adalah tanggal perubahan terakhir.",
          ],
        },
      ],
    },
    terms: {
      title: "Ketentuan Penggunaan",
      intro:
        "Ketentuan ini mengatur pemakaian Brew Log. Dengan memakai aplikasi ini Anda menyetujuinya. Jika tidak, mohon jangan dipakai.",
      sections: [
        {
          h: "Brew Log itu apa",
          p: [
            "Catatan pribadi untuk kopi yang Anda seduh: Anda mencatat apa yang dilakukan, menengoknya lagi, dan membagikannya kalau mau. Ini bukan layanan resep, bukan toko, dan bukan saran profesional.",
          ],
        },
        {
          h: "Akun Anda",
          p: [
            "Anda masuk dengan Google atau tautan email sekali pakai. Jaga akses ke akun dan kotak masuk itu: siapa pun yang bisa masuk bisa melihat seduhan Anda. Kabari kami segera jika Anda merasa ada orang lain yang bisa masuk.",
          ],
        },
        {
          h: "Konten Anda",
          p: [
            "Apa yang Anda catat dan foto adalah milik Anda. Anda hanya memberi kami izin yang diperlukan untuk menyimpan, mengolah, dan menampilkannya kembali kepada Anda — tidak lebih. Kami tidak mempublikasikan seduhan Anda atau memakai foto Anda untuk pemasaran tanpa meminta izin dulu.",
          ],
        },
        {
          h: "Pemakaian yang wajar",
          p: [
            "Jangan mencoba mengakses data orang lain, jangan menguji atau membebani layanan secara sengaja, jangan mengunggah hal yang melanggar hukum atau merugikan, dan jangan memakai aplikasi untuk melanggar hukum.",
          ],
        },
        {
          h: "Ketersediaan dan perubahan",
          p: [
            "Brew Log adalah aplikasi kecil yang dijalankan mandiri. Layanan tersedia apa adanya, dan fiturnya bisa berubah atau dihentikan. Kami akan memberi kabar di aplikasi untuk perubahan yang menghilangkan data atau fitur yang Anda andalkan, dan Anda bisa mengekspor seduhan kapan saja.",
          ],
        },
        {
          h: "Tanpa jaminan",
          p: [
            "Aplikasi disediakan tanpa jaminan apa pun, tersurat maupun tersirat, termasuk kesesuaian untuk tujuan tertentu. Kami tidak menjanjikan layanan bebas gangguan atau bebas kesalahan.",
          ],
        },
        {
          h: "Batasan tanggung jawab",
          p: [
            "Sejauh diizinkan hukum, The One Brew Log tidak bertanggung jawab atas kerugian tidak langsung atau konsekuensial, maupun kehilangan data, yang timbul dari pemakaian aplikasi. Tidak ada yang membatasi tanggung jawab yang tidak dapat dibatasi menurut hukum.",
          ],
        },
        {
          h: "Berhenti memakai",
          p: [
            "Anda bisa berhenti memakai Brew Log kapan saja dan meminta kami menghapus akun Anda. Kami bisa menangguhkan akun yang dipakai untuk merugikan layanan atau orang lain.",
          ],
        },
        {
          h: "Hukum yang berlaku",
          p: ["Ketentuan ini diatur oleh hukum Republik Indonesia."],
        },
      ],
    },
  },
};
