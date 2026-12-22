import type { Cognitive, FractionVisual } from "@/lib/types";

interface SeedQuestion {
  text: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  /** What the question measures, as written in the teacher's question grid (kisi-kisi). */
  indicator: string;
  cognitive: Cognitive;
  visual?: FractionVisual;
}

export const SEED_SLUG = "pecahan-simpeca";
export const SEED_TITLE = "Pecahan Berpembilang Satu";

export const SEED_QUESTIONS: SeedQuestion[] = [
  {
    text: "Pada pecahan 1/8, angka 1 menunjukkan …",
    options: [
      "Jumlah seluruh bagian",
      "Banyaknya bagian yang diambil",
      "Jumlah benda yang dibagi",
      "Banyaknya benda yang utuh",
    ],
    correctIndex: 1,
    explanation:
      "Pada pecahan 1/8, angka 1 disebut pembilang. Pembilang menunjukkan banyaknya bagian yang diambil atau diperhatikan.",
    indicator:
      "Murid dapat menentukan banyaknya bagian yang diambil berdasarkan pecahan yang disajikan dengan tepat.",
    cognitive: "C2",
  },
  {
    text: "Sebuah pizza dipotong menjadi 10 bagian sama besar. Satu bagian pizza ditulis dengan pecahan …",
    options: ["1/10", "10/1", "1/9", "9/1"],
    correctIndex: 0,
    explanation:
      "Pizza dibagi menjadi 10 bagian sama besar. Jika diambil satu bagian, pecahannya adalah 1/10.",
    indicator:
      "Murid dapat menunjukkan bentuk pecahan dari satu bagian benda setelah mengamati benda yang dibagi menjadi beberapa bagian sama besar dengan tepat.",
    cognitive: "C2",
  },
  {
    text: "Pada pecahan 1/12, angka 12 menunjukkan …",
    options: [
      "Banyaknya bagian yang diambil",
      "Jumlah seluruh bagian yang diwarnai",
      "Banyaknya benda yang utuh dibagi menjadi banyak",
      "Jumlah seluruh bagian yang sama besar",
    ],
    correctIndex: 3,
    explanation:
      "Pada pecahan 1/12, angka 12 disebut penyebut. Penyebut menunjukkan jumlah seluruh bagian yang sama besar.",
    indicator:
      "Murid dapat menentukan makna penyebut pada suatu pecahan yang disajikan dengan tepat.",
    cognitive: "C2",
  },
  {
    text: "Perhatikan pecahannya! 1/5, 1/11, 1/7. Pecahan yang nilainya paling besar adalah …",
    options: ["1/11", "1/5", "1/7", "Semuanya sama besar"],
    correctIndex: 1,
    explanation:
      "Di antara pecahan 1/5, 1/11, dan 1/7, pecahan dengan penyebut paling kecil memiliki nilai paling besar. Jadi, 1/5 adalah pecahan terbesar.",
    indicator:
      "Murid dapat menentukan pecahan dengan nilai terbesar setelah diberikan beberapa pecahan berpembilang satu dengan tepat.",
    cognitive: "C3",
  },
  {
    text: "Ayah membagikan satu buah jeruk kepada 4 anak dengan bagian yang sama besar. Pecahan jeruk yang diterima setiap anak adalah …",
    options: ["1/4", "1/2", "4/1", "2/1"],
    correctIndex: 0,
    explanation:
      "Satu buah jeruk dibagikan sama besar kepada 4 anak. Setiap anak memperoleh satu dari empat bagian, yaitu 1/4.",
    indicator:
      "Murid dapat menentukan nilai pecahan berdasarkan masalah pembagian benda secara sama besar dengan tepat.",
    cognitive: "C3",
  },
  {
    text: "Perhatikan gambar! Nilai pecahan pada gambar tersebut adalah …",
    options: ["1/7", "1/5", "6/7", "1/6"],
    correctIndex: 3,
    explanation:
      "Gambar pizza dibagi menjadi 6 bagian sama besar. Satu bagian diwarnai, sehingga nilai pecahannya adalah 1/6.",
    indicator:
      "Murid dapat menunjukkan nilai pecahan berdasarkan gambar bagian benda yang disajikan dengan tepat.",
    cognitive: "C2",
    visual: { kind: "pizza", parts: 6, shaded: 1 },
  },
  {
    text: "1/7 … 1/4. Tanda perbandingan yang tepat untuk melengkapi titik-titik di samping yaitu …",
    options: [">", "=", "<", "Tidak bisa dibandingkan"],
    correctIndex: 2,
    explanation:
      "1/7 lebih kecil daripada 1/4. Pada pecahan dengan pembilang satu, semakin besar penyebutnya, semakin kecil nilai pecahannya.",
    indicator:
      "Murid dapat menentukan tanda perbandingan dari dua pecahan dengan pembilang satu secara tepat.",
    cognitive: "C3",
  },
  {
    text: "Perhatikan gambar! Angka yang menunjukkan penyebut dari pecahan pada gambar cokelat yaitu …",
    options: ["Tiga", "Empat", "Lima", "Satu"],
    correctIndex: 1,
    explanation:
      "Cokelat dibagi menjadi 4 bagian sama besar. Angka 4 merupakan penyebut karena menunjukkan jumlah seluruh bagian.",
    indicator:
      "Murid dapat menafsirkan nilai penyebut suatu pecahan berdasarkan gambar bagian benda yang disajikan.",
    cognitive: "C2",
    visual: { kind: "cokelat", parts: 4, shaded: 1 },
  },
  {
    text: "Perhatikan gambar! Pernyataan yang tepat untuk menggambarkan bagian yang berwarna merah adalah …",
    options: [
      "Satu bagian dari delapan bagian yang sama besar",
      "Satu bagian dari tujuh bagian yang sama besar",
      "Satu lingkaran dibagi menjadi satu bagian",
      "Satu lingkaran dibagi menjadi dua bagian",
    ],
    correctIndex: 0,
    explanation:
      "Gambar lingkaran dibagi menjadi 8 bagian sama besar dan satu bagian diwarnai. Oleh karena itu, pecahannya adalah 1/8.",
    indicator:
      "Murid dapat menentukan pernyataan pecahan berdasarkan gambar bagian yang berwarna dengan tepat.",
    cognitive: "C3",
    visual: { kind: "lingkaran", parts: 8, shaded: 1 },
  },
  {
    text: "Ani sedang melihat panjang pita sesuai dengan warna berikut! Merah: 1/9, Kuning: 1/7, Hijau: 1/10. Urutan warna dari yang terkecil adalah …",
    options: ["Merah, Kuning, Hijau", "Kuning, Merah, Hijau", "Hijau, Merah, Kuning", "Kuning, Hijau, Merah"],
    correctIndex: 2,
    explanation:
      "Urutan dari nilai terkecil adalah 1/10, 1/9, kemudian 1/7. Jadi, urutan warnanya adalah hijau, merah, kuning.",
    indicator:
      "Murid dapat mengurutkan pecahan berpembilang satu dari nilai terkecil berdasarkan pecahan yang disajikan dengan tepat.",
    cognitive: "C3",
  },
];
