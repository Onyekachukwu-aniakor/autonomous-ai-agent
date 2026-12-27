// Backup wording, copied from section 5 of business-rules.md. A test compares the
// two, so change both together. Languages other than English are sent only once an
// admin adds them to the checkedLanguages setting.
export const SUBJECTS = {
  en: 'Your order {orderNumber}',
  fr: 'Votre commande : {orderNumber}',
  ig: 'Ngwaahịa ị zụrụ: {orderNumber}',
  ha: 'Odarku: {orderNumber}',
  yo: 'Ọjà tí ẹ rà: {orderNumber}',
};

export const TEMPLATES = {
  en: {
    withEta:
      "Hi {firstName}, your order {orderNumber} is running late. The carrier now expects to deliver it on {newEta}. We're sorry for the wait. We're keeping an eye on it and will let you know if anything changes. You can reply to this email if you need help.",
    withoutEta:
      "Hi {firstName}, your order {orderNumber} is running late and we're looking into it. We're sorry for the wait. We'll update you as soon as we know more. You can reply to this email if you need help.",
    backOnTrack:
      'Hi {firstName}, good news: your order {orderNumber} is moving again and is expected on {newEta}. Thank you for your patience.',
    delivered:
      "Hi {firstName}, the carrier has marked your order {orderNumber} as delivered. We're sorry it arrived later than planned. If you don't have it, reply to this email and we'll help.",
  },
  fr: {
    withEta:
      "Bonjour {firstName}, votre commande {orderNumber} a pris du retard. Le transporteur prévoit maintenant de la livrer le {newEta}. Nous sommes désolés pour cette attente. Nous suivons la situation et vous préviendrons en cas de changement. Vous pouvez répondre à cet e-mail si vous avez besoin d'aide.",
    withoutEta:
      "Bonjour {firstName}, votre commande {orderNumber} a pris du retard et nous cherchons à en savoir plus. Nous sommes désolés pour cette attente. Nous vous donnerons des nouvelles dès que possible. Vous pouvez répondre à cet e-mail si vous avez besoin d'aide.",
    backOnTrack:
      'Bonjour {firstName}, bonne nouvelle : votre commande {orderNumber} est de nouveau en route et devrait arriver le {newEta}. Merci de votre patience.',
    delivered:
      "Bonjour {firstName}, le transporteur indique que votre commande {orderNumber} a été livrée. Nous sommes désolés qu'elle soit arrivée plus tard que prévu. Si vous ne l'avez pas reçue, répondez à cet e-mail et nous vous aiderons.",
  },
  ig: {
    withEta:
      'Ndewo {firstName}, ngwaahịa ị zụrụ (nọmba {orderNumber}) na-egbu oge. Ụlọ ọrụ na-ebu ya na-atụ anya ugbu a iwetara gị ya na {newEta}. Ndo maka ichere a. Anyị na-eleba ya anya, anyị ga-agwakwa gị ma ọ bụrụ na ihe ọ bụla agbanwee. Ị nwere ike ịza email a ma ọ bụrụ na ị chọrọ enyemaka.',
    withoutEta:
      'Ndewo {firstName}, ngwaahịa ị zụrụ (nọmba {orderNumber}) na-egbu oge, anyị na-achọpụtakwa ihe kpatara ya. Ndo maka ichere a. Anyị ga-agwa gị ozugbo anyị matakwuru. Ị nwere ike ịza email a ma ọ bụrụ na ị chọrọ enyemaka.',
    backOnTrack:
      'Ndewo {firstName}, ozi ọma: ngwaahịa ị zụrụ (nọmba {orderNumber}) amalitela ịga ije ọzọ, a na-atụkwa anya na ọ ga-abịarute na {newEta}. Daalụ maka ndidi gị.',
    delivered:
      'Ndewo {firstName}, ụlọ ọrụ na-ebu ngwaahịa kwuru na e wetarala gị ngwaahịa ị zụrụ (nọmba {orderNumber}). Ndo na ọ bịarutere mgbe oge a tụrụ anya ya gachara. Ọ bụrụ na i nwetaghị ya, zaa email a, anyị ga-enyere gị aka.',
  },
  ha: {
    withEta:
      'Sannu {firstName}, odarku mai lamba {orderNumber} ta yi jinkiri. Kamfanin jigilar kaya yanzu yana sa ran kawo ta a ranar {newEta}. Muna ba ku haƙuri saboda jiran. Muna bibiyar lamarin kuma za mu sanar da ku idan wani abu ya canza. Kuna iya amsa wannan imel idan kuna buƙatar taimako.',
    withoutEta:
      'Sannu {firstName}, odarku mai lamba {orderNumber} ta yi jinkiri kuma muna bincike kan lamarin. Muna ba ku haƙuri saboda jiran. Za mu sanar da ku da zarar mun sami ƙarin bayani. Kuna iya amsa wannan imel idan kuna buƙatar taimako.',
    backOnTrack:
      'Sannu {firstName}, albishir: odarku mai lamba {orderNumber} ta ci gaba da tafiya kuma ana sa ran isowarta a ranar {newEta}. Mun gode da haƙurinku.',
    delivered:
      'Sannu {firstName}, kamfanin jigilar kaya ya nuna cewa an kai muku odarku mai lamba {orderNumber}. Muna ba ku haƙuri saboda ta iso a makare. Idan ba ku same ta ba, ku amsa wannan imel kuma za mu taimaka muku.',
  },
  yo: {
    withEta:
      'Ẹ n lẹ́ {firstName}, ọjà tí ẹ rà (nọ́ńbà {orderNumber}) ti ń pẹ́. Ilé-iṣẹ́ tó ń gbé e ń retí báyìí láti gbé e dé ní {newEta}. Ẹ jọ̀ọ́, ẹ má bínú fún ìdúró yìí. A ń mójú tó o, a ó sì jẹ́ kí ẹ mọ̀ bí ohunkóhun bá yí padà. Ẹ lè fèsì sí ímeèlì yìí bí ẹ bá nílò ìrànlọ́wọ́.',
    withoutEta:
      'Ẹ n lẹ́ {firstName}, ọjà tí ẹ rà (nọ́ńbà {orderNumber}) ti ń pẹ́, a sì ń wádìí ohun tó fà á. Ẹ jọ̀ọ́, ẹ má bínú fún ìdúró yìí. A ó jẹ́ kí ẹ mọ̀ ní kété tí a bá mọ̀ sí i. Ẹ lè fèsì sí ímeèlì yìí bí ẹ bá nílò ìrànlọ́wọ́.',
    backOnTrack:
      'Ẹ n lẹ́ {firstName}, ìròyìn ayọ̀: ọjà tí ẹ rà (nọ́ńbà {orderNumber}) ti ń bọ̀ lọ́nà padà, a sì ń retí pé yóò dé ní {newEta}. Ẹ ṣeun fún sùúrù yín.',
    delivered:
      'Ẹ n lẹ́ {firstName}, ilé-iṣẹ́ tó ń gbé ọjà sọ pé wọ́n ti gbé ọjà tí ẹ rà (nọ́ńbà {orderNumber}) dé ọ̀dọ̀ yín. Ẹ jọ̀ọ́, ẹ má bínú pé ó pẹ́ ju bí a ti retí lọ. Bí ẹ kò bá tíì rí i gbà, ẹ fèsì sí ímeèlì yìí, a ó sì ràn yín lọ́wọ́.',
  },
};
