// Налаштування Firebase (проєкт chushanie). Якщо поставити null, вхід і відгуки в застосунку сховаються.
// Ці значення не секретні, їх бачить кожен відвідувач: доступ до даних обмежують правила з firestore.rules.
export default {
  apiKey: "AIzaSyDJebVouX1RbwI8kknpCC5WgYtkCnxO30w",
  authDomain: "chushanie.firebaseapp.com",
  projectId: "chushanie",
  appId: "1:486384226646:web:0c50d31997dc8da99906f7",
  push: "BFavyGigva-zQJ0NrWnktok4UJJ-OzCUBZU0KWpfDsaDZZKZOps7rRz4EO5TsLCbdD8Fy3vAlwfp7zUmc_ntDvc", // відкритий ключ сповіщень; закритий лежить у секретах GitHub
  google: true, // кнопка «Продовжити з Google»; спосіб увімкнено в консолі Firebase
};
