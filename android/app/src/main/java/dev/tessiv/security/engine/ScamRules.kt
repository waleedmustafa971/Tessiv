package dev.tessiv.security.engine

import org.json.JSONArray
import org.json.JSONObject
import java.net.IDN
import java.text.Normalizer

/**
 * Public Suffix List matcher (publicsuffix.org, MPL 2.0). Rules are kept in ASCII (punycode) form so a host is
 * compared after the same conversion a browser applies.
 */
class PublicSuffixList(text: String) {
    private val rules = HashSet<String>()
    private val wildcards = HashSet<String>()
    private val exceptions = HashSet<String>()

    init {
        for (raw in text.lineSequence()) {
            val line = raw.trim().substringBefore(' ')
            if (line.isEmpty() || line.startsWith("//")) continue
            when {
                line.startsWith("!") -> ascii(line.substring(1))?.let(exceptions::add)
                line.startsWith("*.") -> ascii(line.substring(2))?.let(wildcards::add)
                else -> ascii(line)?.let(rules::add)
            }
        }
    }

    val size get() = rules.size + wildcards.size + exceptions.size

    /** The public suffix of an ASCII host, or null when its ending is not on the list. */
    fun suffix(host: String): String? {
        val labels = host.split('.')
        // Candidates run from longest to shortest, so the first match is the longest rule; exceptions beat wildcards.
        for (i in labels.indices) {
            val candidate = labels.subList(i, labels.size).joinToString(".")
            if (candidate in exceptions) return labels.subList(i + 1, labels.size).joinToString(".")
            if (candidate in rules) return candidate
            if (i + 1 < labels.size && labels.subList(i + 1, labels.size).joinToString(".") in wildcards) return candidate
        }
        return null
    }

    /** The registrable domain ("example.co.uk" for "a.b.example.co.uk"), or null for a bare suffix. */
    fun registrable(host: String): String? {
        val suffix = suffix(host) ?: host.substringAfterLast('.')
        if (host == suffix || !host.endsWith(".$suffix")) return null
        return host.removeSuffix(".$suffix").substringAfterLast('.') + "." + suffix
    }

    companion object {
        fun ascii(name: String): String? = try {
            IDN.toASCII(name, IDN.ALLOW_UNASSIGNED).lowercase().takeIf { it.isNotEmpty() }
        } catch (_: Exception) { null }
    }
}

enum class ScamLevel(val key: String) { WARNING("warning"), CAUTION("caution"), INFO("info") }

data class ScamSignal(val id: String, val level: ScamLevel, val title: String, val detail: String) {
    fun json(): JSONObject = JSONObject().put("id", id).put("level", level.key).put("title", title).put("detail", detail)
}

data class LinkReport(
    val text: String, val scheme: String?, val asciiHost: String, val unicodeHost: String,
    val registrable: String?, val signals: List<ScamSignal>,
) {
    fun json(): JSONObject = JSONObject().put("text", text.take(300)).put("scheme", scheme ?: JSONObject.NULL).put("host", asciiHost)
        .put("unicodeHost", unicodeHost).put("idn", asciiHost != unicodeHost).put("registrable", registrable ?: JSONObject.NULL)
        .put("signals", JSONArray(signals.map { it.json() }))
}

data class ScamReport(
    val level: String, val title: String, val detail: String,
    val links: List<LinkReport>, val signals: List<ScamSignal>, val length: Int, val truncated: Boolean,
) {
    fun json(): JSONObject = JSONObject().put("level", level).put("title", title).put("detail", detail)
        .put("links", JSONArray(links.map { it.json() })).put("signals", JSONArray(signals.map { it.json() }))
        .put("length", length).put("truncated", truncated)

    /** Structured facts for the on-device AI. No full message text: only a short, sanitized excerpt is added by the caller. */
    fun facts(): JSONObject = JSONObject().put("tessivLevel", level).put("summary", title)
        .put("messageSigns", JSONArray(signals.map { it.title }))
        .put("links", JSONArray(links.map { l ->
            JSONObject().put("goesTo", l.registrable ?: l.asciiHost).put("fullHost", l.unicodeHost).put("signs", JSONArray(l.signals.map { it.title }))
        }))
}

/**
 * Deterministic checks for scam signs in a message the user chose to check. Nothing is opened, expanded, looked up
 * or stored: every result comes from the text itself plus bundled lists. A result without signs is never "safe".
 */
class ScamRules(private val suffixes: PublicSuffixList) {
    companion object {
        const val MAX_CHARS = 10_000
        const val MAX_LINKS = 20

        /** Left-to-right isolation, so an address inside Arabic or bidi-crafted text cannot be visually reordered. */
        fun iso(s: String) = "⁦$s⁩"

        private data class Brand(val name: String, val keys: List<String>, val mentions: List<String>, val official: Set<String>)

        // A short list of often-imitated names in English and Arabic messages, with addresses the brand is known to use.
        // A company can use other addresses too, so a mismatch is a caution, not proof.
        private val brands = listOf(
            Brand("PayPal", listOf("paypal"), listOf("paypal", "باي بال"), setOf("paypal.com", "paypal.me", "paypal-community.com")),
            Brand("Apple", listOf("apple", "icloud", "appleid"), listOf("apple id", "icloud", "iphone", "آبل"), setOf("apple.com", "icloud.com", "apple.co", "me.com", "apple.news")),
            Brand("Google", listOf("google", "gmail"), listOf("google", "gmail", "جوجل", "قوقل"), setOf("google.com", "g.co", "goo.gl", "gmail.com", "googleapis.com", "gstatic.com", "googlevideo.com", "youtube.com", "youtu.be", "android.com", "googleusercontent.com", "withgoogle.com", "google.ae", "google.com.sa")),
            Brand("Microsoft", listOf("microsoft", "outlook", "office365", "hotmail"), listOf("microsoft", "outlook", "office 365", "hotmail", "مايكروسوفت"), setOf("microsoft.com", "live.com", "outlook.com", "office.com", "microsoftonline.com", "hotmail.com", "msn.com", "aka.ms", "office365.com", "sharepoint.com")),
            Brand("Amazon", listOf("amazon", "amzn"), listOf("amazon", "امازون", "أمازون"), setOf("amazon.com", "amazon.ae", "amazon.sa", "amazon.eg", "amazon.co.uk", "amazon.de", "amazon.in", "amzn.to", "amzn.eu", "a.co", "aws.amazon.com")),
            Brand("Netflix", listOf("netflix"), listOf("netflix", "نتفليكس"), setOf("netflix.com", "netflix.net", "nflxext.com")),
            Brand("WhatsApp", listOf("whatsapp"), listOf("whatsapp", "واتساب", "واتس اب"), setOf("whatsapp.com", "whatsapp.net", "wa.me")),
            Brand("Facebook", listOf("facebook"), listOf("facebook", "فيسبوك", "فيس بوك"), setOf("facebook.com", "fb.com", "fb.me", "meta.com", "messenger.com", "facebookmail.com")),
            Brand("Instagram", listOf("instagram"), listOf("instagram", "انستغرام", "انستقرام"), setOf("instagram.com", "instagr.am")),
            Brand("DHL", listOf("dhl"), listOf("DHL", "دي اتش ال"), setOf("dhl.com", "dhl.de", "dhl.ae", "dhlparcel.com")),
            Brand("FedEx", listOf("fedex"), listOf("fedex", "فيديكس"), setOf("fedex.com")),
            Brand("UPS", listOf("ups"), listOf("UPS"), setOf("ups.com")),
            Brand("Aramex", listOf("aramex"), listOf("aramex", "ارامكس", "أرامكس"), setOf("aramex.com")),
            Brand("Emirates Post", listOf("emiratespost"), listOf("emirates post", "بريد الامارات", "بريد الإمارات"), setOf("emiratespost.ae", "epg.gov.ae")),
            Brand("Emirates NBD", listOf("emiratesnbd", "enbd"), listOf("emirates nbd", "الإمارات دبي الوطني", "الامارات دبي الوطني"), setOf("emiratesnbd.com", "emiratesnbd.ae")),
            Brand("ADCB", listOf("adcb"), listOf("ADCB", "بنك أبوظبي التجاري", "بنك ابوظبي التجاري"), setOf("adcb.com")),
            Brand("First Abu Dhabi Bank", listOf("bankfab"), listOf("first abu dhabi bank", "بنك أبوظبي الأول", "بنك ابوظبي الاول"), setOf("bankfab.com")),
            Brand("Mashreq", listOf("mashreq"), listOf("mashreq"), setOf("mashreq.com", "mashreqbank.com", "mashreqneo.com")),
            Brand("e& (Etisalat)", listOf("etisalat"), listOf("etisalat", "اتصالات"), setOf("etisalat.ae", "eand.com", "eand.ae", "etisalat.com")),
            Brand("Dubai Police", listOf("dubaipolice"), listOf("dubai police", "شرطة دبي"), setOf("dubaipolice.gov.ae")),
            Brand("RTA", listOf("rta"), listOf("rta dubai", "هيئة الطرق والمواصلات"), setOf("rta.ae")),
            Brand("Absher", listOf("absher"), listOf("absher"), setOf("absher.sa")),
            Brand("STC", listOf("stcpay"), listOf("STC pay", "اس تي سي باي"), setOf("stc.com.sa", "stcpay.com.sa")),
            Brand("Binance", listOf("binance"), listOf("binance", "بينانس"), setOf("binance.com")),
            Brand("Telegram", listOf("telegram"), listOf("telegram", "تيليجرام", "تلغرام"), setOf("telegram.org", "t.me", "telegram.me")),
        )

        private val shorteners = setOf(
            "bit.ly", "tinyurl.com", "t.co", "goo.gl", "is.gd", "ow.ly", "cutt.ly", "rebrand.ly", "shorturl.at", "rb.gy",
            "tiny.cc", "s.id", "t.ly", "v.gd", "buff.ly", "lnkd.in", "bitly.com", "short.gy", "shorturl.com", "tiny.one", "qrco.de", "urlz.fr",
        )

        // Cyrillic and Greek letters that look like Latin ones, and digit or letter swaps used to imitate names.
        private val confusables = mapOf(
            'а' to 'a', 'е' to 'e', 'о' to 'o', 'р' to 'p', 'с' to 'c', 'у' to 'y', 'х' to 'x', 'і' to 'i', 'ј' to 'j', 'ѕ' to 's',
            'ԁ' to 'd', 'ӏ' to 'l', 'һ' to 'h', 'ԛ' to 'q', 'ԝ' to 'w', 'к' to 'k', 'м' to 'm', 'т' to 't', 'в' to 'b', 'н' to 'h',
            'ο' to 'o', 'α' to 'a', 'ν' to 'v', 'ρ' to 'p', 'τ' to 't', 'ι' to 'i', 'κ' to 'k', 'ε' to 'e', 'υ' to 'u', 'χ' to 'x',
            'ı' to 'i', 'ł' to 'l', 'ɡ' to 'g', 'ƅ' to 'b',
        )

        private val explicitLink = Regex("(?i)(?:[a-z][a-z0-9+.-]{1,15}://|www\\.)\\S+")
        private val bareLink = Regex("^[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]*[\\p{L}\\p{N}])?(?:\\.[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]*[\\p{L}\\p{N}])?)+\\.?(?::\\d{1,5})?(?:[/?#]\\S*)?$")
        private const val TRAILING = ".,;:!?)]}>'\"»”’،؛؟…"
        private const val LEADING = "([{<'\"«“‘"
        private val invisible = Regex("[\\u200B-\\u200D\\u2060\\uFEFF\\u00AD]")
        private val overrides = Regex("[\\u202D\\u202E]")
        private val numericHost = Regex("^(?:0x[0-9a-f]+|\\d+)(?:\\.(?:0x[0-9a-f]+|\\d+)){0,3}$")
        private val dottedQuad = Regex("^\\d{1,3}(?:\\.\\d{1,3}){3}$")
    }

    private class Phrase(val id: String, val level: ScamLevel, val title: String, val detail: String, val patterns: List<Regex>)

    private val phrases = listOf(
        // Base levels apply to the phrase on its own; check() raises them when they appear with links or with each other.
        Phrase("urgency", ScamLevel.INFO, "Pressure to act fast",
            "The message pushes you to act quickly or warns that something will be blocked. Scammers use pressure so you don't stop to check.",
            en("urgent(ly)?", "immediately", "right away", "within \\d+ ?(hours?|hrs?|minutes?|mins?|days?)", "today only", "last chance",
                "final (notice|warning|reminder)", "act now", "as soon as possible", "expires? (today|tonight|soon)",
                "will be (suspended|blocked|closed|deactivated|disabled|terminated|deleted|locked|cancell?ed)",
                "has been (suspended|blocked|locked|restricted|limited|deactivated|disabled)") +
                ar("عاجل", "فورا", "فوري", "خلال \\d+ ساع", "خلال ساعات", "اخر فرصه", "انذار نهائي", "تحذير نهائي", "اشعار نهائي",
                    "سيتم ايقاف", "سيتم تعليق", "سيتم حظر", "سيتم اغلاق", "سيتم الغاء", "تم ايقاف", "تم تعليق", "تم حظر")),
        Phrase("payment", ScamLevel.INFO, "Asks for money",
            "The message asks for a payment, fee, transfer or gift card. Real companies rarely ask for payment through a message link.",
            en("pay(ment)? (now|the|a|your|online)", "make (a|the) payment", "(small|delivery|customs|service|processing|release|redelivery) (fee|charge|duty|payment)",
                "fees? (of|is|are) ", "gift ?cards?", "bitcoin", "crypto(currency)?", "usdt", "wire (the )?(money|transfer)", "bank transfer",
                "outstanding (balance|amount|payment)", "unpaid", "traffic fine", "pay (the|your) fine", "settle (the|your)") +
                ar("ادفع", "سداد", "دفع رسوم", "رسوم", "تحويل مبلغ", "حوال[هة]", "بطاقه هدايا", "بيتكوين", "عملات رقميه", "مبلغ مستحق", "غير مدفوع", "مخالفه مروريه", "مخالفات")),
        Phrase("credentials", ScamLevel.CAUTION, "Asks for codes, passwords or card details",
            "The message asks you to confirm your account or share a code, password or card number. Banks and companies never ask for these by message.",
            en("verify your (account|identity|details|information|card|payment)", "confirm your (account|identity|details|information|card|payment|password)",
                "update your (account|details|information|card|payment|billing|bank)", "(re-?)?activate your (account|card)",
                "(enter|provide|send|share|give|tell)( us| me)? (your|the) (password|pin|otp|one[- ]time|verification code|security code|code|cvv|card (number|details)|login)",
                "(send|share|forward) (me |us )?(the |this )?code", "card number", "\\bcvv\\b", "login details", "sign in to (avoid|prevent|restore)") +
                ar("(ارسل|ارسال|شارك|زودنا ب|ادخل|اكتب)\\s?(لنا )?(رمز|الرمز|كود|الكود|كلمه المرور|الرقم السري|رقم البطاقه)", "تحديث بياناتك", "تحديث البيانات",
                    "تاكيد حسابك", "تاكيد بياناتك", "تفعيل حسابك", "رقم البطاقه", "الرقم السري للبطاقه")),
        Phrase("prize", ScamLevel.CAUTION, "Promises a prize or reward",
            "The message says you won something or can claim a reward. Unexpected prizes are a common way to get people to pay or share details.",
            en("you('ve| have)? (won|been selected)", "\\bwinner\\b", "\\bprize\\b", "lottery", "claim (your|the) (prize|reward|gift|money|refund|bonus)",
                "free (gift|iphone|reward)", "cash ?back reward", "double your (money|bitcoin|crypto|investment|deposit)", "guaranteed (profits?|returns?|income)") +
                ar("ارباح مضمونه", "ربح مضمون", "ربحت", "فزت", "جايزه", "فايز", "تم اختيارك", "استلم هديتك", "هديه مجانيه")),
        Phrase("delivery", ScamLevel.INFO, "Mentions a parcel or delivery problem",
            "Fake delivery messages are common. If you are expecting a parcel, check it in the courier's official app or website instead of the link.",
            en("(parcel|package|shipment|delivery|order) (could not|couldn't|cannot|can't|was not|wasn't|is not) (be )?delivered", "delivery (failed|attempt|on hold|suspended|unsuccessful)",
                "redeliver", "held at (customs|the depot|our warehouse)", "(update|confirm) (your )?(delivery|shipping) address", "address (is )?(incomplete|incorrect|invalid)") +
                ar("شحنتك", "طردك", "تعذر توصيل", "تعذر التوصيل", "اعاده التوصيل", "اعاده جدوله", "عنوان غير مكتمل", "عنوان غير صحيح", "محتجز")),
        Phrase("remote", ScamLevel.WARNING, "Asks you to install an app or share your screen",
            "Scammers ask people to install remote-control or other apps so they can see the screen, read codes or take over accounts.",
            en("anydesk", "teamviewer", "quick ?support", "rustdesk", "screen ?shar(e|ing)", "(install|download) (this|the|our) (app|application|apk)") +
                ar("انيديسك", "تيم فيور", "(حمل|ثبت|نزل) (هذا )?التطبيق", "مشاركه الشاشه")),
    )

    // "Do not share this code" is what genuine one-time-code messages say, so negated phrases never count.
    private fun en(vararg p: String) = p.map { Regex("(?i)(?<!not )(?<!never )(?<!n't )(?<![\\p{L}])(?:$it)") }
    // Arabic words may carry a joined prefix (و، ف، ب، ل، ال); a negation (لا) before the word cancels it.
    private fun ar(vararg p: String) = p.map { Regex("(?<!لا )(?<![\\p{L}])(?:وال|بال|فال|لل|ال|و|ف|ب|ل)?(?:$it)") }

    /** Arabic matching ignores diacritics and common letter variants; Latin text is compared in lower case. */
    fun normalize(text: String): String {
        val decomposed = Normalizer.normalize(text, Normalizer.Form.NFKC)
        val sb = StringBuilder(decomposed.length)
        for (c in decomposed) {
            when (c) {
                in 'ً'..'ٟ', 'ٰ', 'ـ' -> {}
                'أ', 'إ', 'آ', 'ٱ' -> sb.append('ا')
                'ى' -> sb.append('ي')
                'ة' -> sb.append('ه')
                'ؤ' -> sb.append('و')
                'ئ' -> sb.append('ي')
                else -> sb.append(c.lowercaseChar())
            }
        }
        return sb.toString().replace(invisible, "").replace(Regex("\\s+"), " ")
    }

    fun check(input: String): ScamReport {
        val truncated = input.length > MAX_CHARS
        val text = if (truncated) input.take(MAX_CHARS) else input
        val normalized = normalize(text)
        val messageSignals = mutableListOf<ScamSignal>()

        if (overrides.containsMatchIn(text)) messageSignals += ScamSignal("bidi_override", ScamLevel.WARNING, "Hidden text-direction characters",
            "The message contains invisible characters that reverse how text is shown. They are used to disguise links and file names.")

        val hits = phrases.filter { p -> p.patterns.any { it.containsMatchIn(normalized) } }
        val links = extractLinks(text).take(MAX_LINKS).map { analyzeLink(it) }

        val mentioned = brands.filter { b -> b.mentions.any { m -> mentions(text, normalized, m) } }
        val hasLink = links.isNotEmpty()
        for (brand in mentioned) {
            if (!hasLink) continue
            val matching = links.any { l -> l.registrable != null && isOfficial(brand, l.registrable) }
            if (!matching) {
                val targets = links.mapNotNull { it.registrable ?: it.asciiHost }.distinct().take(3).joinToString(", ") { iso(it) }
                messageSignals += ScamSignal("brand_mismatch_${brand.keys.first()}", if (hits.any { it.id == "credentials" || it.id == "payment" }) ScamLevel.WARNING else ScamLevel.CAUTION,
                    "Mentions ${brand.name}, but links elsewhere",
                    "The message talks about ${brand.name}, but its link goes to $targets, which is not an address Tessiv knows ${brand.name} uses. Companies can use other addresses, so check in ${brand.name}'s official app instead.")
            }
        }
        val ids = hits.map { it.id }.toSet()
        for (p in hits) {
            val level = when {
                // Asking for codes or card details next to a link is the classic phishing pattern.
                p.id == "credentials" && hasLink -> ScamLevel.WARNING
                // A bill reminder or an "urgent" note from a friend is normal; with a link, or pressure to pay, it is a caution.
                p.id == "payment" && (hasLink || "urgency" in ids) -> ScamLevel.CAUTION
                p.id == "urgency" && (hasLink || "payment" in ids || "credentials" in ids) -> ScamLevel.CAUTION
                else -> p.level
            }
            messageSignals += ScamSignal(p.id, level, p.title, p.detail)
        }
        if (hasLink && "payment" in ids && ids.any { it in setOf("urgency", "delivery", "prize") })
            messageSignals += ScamSignal("pattern_pay_link", ScamLevel.WARNING, "A common scam pattern",
                "Pressure or a delivery or prize story, a request for money, and a link together are how most payment scams work.")

        val all = messageSignals + links.flatMap { it.signals }
        val level = when {
            all.any { it.level == ScamLevel.WARNING } -> "warning"
            all.any { it.level == ScamLevel.CAUTION } -> "caution"
            else -> "none"
        }
        val (title, detail) = when (level) {
            "warning" -> "Strong warning signs" to "This message has signs that are common in scams. Don't open its links, pay, or share codes. If it claims to be from a company you use, contact them through their official app or number."
            "caution" -> "Some warning signs" to "Some parts of this message are common in scams. Check with the sender through a way you already trust before you act on it."
            else -> "No warning signs found" to "Tessiv didn't find the signs it checks for. That does not mean the message is safe: if you didn't expect it, contact the sender through a way you already trust."
        }
        return ScamReport(level, title, detail, links, messageSignals, input.length, truncated)
    }

    /** Latin names must stand alone ("ups" must not match "groups"); short names written in capitals match only in capitals. */
    private fun mentions(text: String, normalizedText: String, mention: String): Boolean {
        val caseSensitive = mention.any { it in 'A'..'Z' }
        val haystack = if (caseSensitive) text else normalizedText
        val needle = if (caseSensitive) mention else normalize(mention)
        if (!haystack.contains(needle)) return false
        if (needle.none { it in 'a'..'z' || it in 'A'..'Z' }) return true
        return Regex("(?<![\\p{L}\\p{N}])${Regex.escape(needle)}(?![\\p{L}\\p{N}])").containsMatchIn(haystack)
    }

    private fun isOfficial(brand: Brand, registrable: String): Boolean {
        if (registrable in brand.official) return true
        // brand.<country code> such as amazon.ae or google.com.sa: treated as the company's regional site.
        val label = registrable.substringBefore('.')
        val suffix = registrable.substringAfter('.')
        return label in brand.keys && countryCode(suffix)
    }

    private fun countryCode(suffix: String): Boolean {
        val parts = suffix.split('.')
        return parts.last().length == 2 && (parts.size == 1 || parts.first() in setOf("com", "co", "net", "org", "gov"))
    }

    /** Finds addresses written with a scheme, starting with www., or as a bare domain with a known ending. */
    fun extractLinks(text: String): List<String> {
        val found = LinkedHashSet<String>()
        for (raw in text.split(Regex("[\\s\\u00A0]+"))) {
            if (raw.isEmpty()) continue
            val explicit = explicitLink.find(raw)
            val token = trim(explicit?.value ?: raw)
            if (token.isEmpty()) continue
            if (explicit != null) { found += token; continue }
            if ('@' in token.substringBefore('/')) continue // e-mail address
            if (!bareLink.matches(token.replace(invisible, ""))) continue
            val host = token.replace(invisible, "").substringBefore('/').substringBefore('?').substringBefore('#').substringBefore(':').trimEnd('.')
            val ascii = PublicSuffixList.ascii(host) ?: continue
            if (ascii.split('.').last().all { it.isDigit() }) continue
            if (suffixes.suffix(ascii) == null || suffixes.registrable(ascii) == null) continue
            found += token
        }
        return found.toList()
    }

    private fun trim(s: String): String {
        var t = s
        while (t.isNotEmpty() && t.first() in LEADING) t = t.drop(1)
        while (t.isNotEmpty() && t.last() in TRAILING) t = t.dropLast(1)
        return t
    }

    fun analyzeLink(original: String): LinkReport {
        val signals = mutableListOf<ScamSignal>()
        if (invisible.containsMatchIn(original)) signals += ScamSignal("invisible", ScamLevel.WARNING, "Hidden characters in the address",
            "This address contains invisible characters. They can make an address look like a different one.")
        val link = original.replace(invisible, "")
        // "host:port" must not be read as a scheme, so a scheme needs "//" unless it is one that never has one.
        val schemeMatch = Regex("^([a-zA-Z][a-zA-Z0-9+.-]{1,15})://").find(link)
            ?: Regex("^(javascript|data|intent|mailto|tel|sms|file|content):", RegexOption.IGNORE_CASE).find(link)
        val scheme = schemeMatch?.groupValues?.get(1)?.lowercase()
        val rest = if (schemeMatch != null) link.substring(schemeMatch.value.length) else link
        // Browsers treat a backslash like a slash in web addresses.
        val authority = rest.takeWhile { it !in "/?#\\" }
        val path = rest.drop(authority.length)
        val at = authority.lastIndexOf('@')
        val userInfo = if (at >= 0) authority.substring(0, at) else null
        val hostPort = if (at >= 0) authority.substring(at + 1) else authority
        val rawHost = if (hostPort.startsWith("[")) hostPort.substringBefore(']') + "]" else hostPort.substringBefore(':')
        val port = if (hostPort.startsWith("[")) hostPort.substringAfter("]", "").removePrefix(":") else hostPort.substringAfter(':', "")
        val host = rawHost.trimEnd('.').lowercase()

        if (scheme != null && scheme !in setOf("http", "https")) {
            val level = if (scheme in setOf("javascript", "data", "intent", "file", "content")) ScamLevel.WARNING else ScamLevel.INFO
            signals += ScamSignal("scheme", level, "Not a normal web link", "This link starts with \"$scheme:\" instead of https. Such links can open apps or run code.")
            // Links such as javascript: or tel: have no web address to read.
            if (schemeMatch?.value?.endsWith("//") != true) return LinkReport(original.take(300), scheme, "", "", null, signals)
        }
        if (host.isEmpty() || host.length > 253 || '%' in host) {
            signals += ScamSignal("malformed", ScamLevel.CAUTION, "Address could not be read", "Tessiv could not read where this link goes. Malformed or encoded addresses are sometimes used to hide the destination.")
            return LinkReport(original, scheme, host, host, null, signals)
        }
        if (host.startsWith("[") || numericHost.matches(host)) {
            signals += ScamSignal("ip_address", ScamLevel.CAUTION, "Goes to a number instead of a name",
                "This link goes to ${iso(host)}, a numeric address rather than a website name. Real companies almost always use their name.")
            if (!host.startsWith("[") && !dottedQuad.matches(host)) signals += ScamSignal("ip_obfuscated", ScamLevel.WARNING, "Disguised numeric address",
                "The address is written in an unusual number format that browsers still accept, a way to hide where a link goes.")
            if (userInfo != null) signals += userInfoSignal(userInfo, host)
            return LinkReport(original, scheme, host, host, null, signals)
        }
        val ascii = PublicSuffixList.ascii(host)
        if (ascii == null) {
            signals += ScamSignal("malformed", ScamLevel.CAUTION, "Address could not be read", "Tessiv could not read where this link goes. Malformed or encoded addresses are sometimes used to hide the destination.")
            return LinkReport(original, scheme, host, host, null, signals)
        }
        val unicode = try { IDN.toUnicode(ascii, IDN.ALLOW_UNASSIGNED) } catch (_: Exception) { ascii }
        val registrable = suffixes.registrable(ascii)
        if (userInfo != null) signals += userInfoSignal(userInfo, registrable ?: ascii)
        if (registrable != null && registrable in shorteners) signals += ScamSignal("shortener", ScamLevel.CAUTION, "Shortened link",
            "This is a link shortener (${iso(registrable)}). Tessiv can't see where it really leads without opening it, and it never opens links.")
        if (scheme == "http") signals += ScamSignal("http", ScamLevel.INFO, "Not encrypted", "This link uses http, so anything you type on that page could be read by others on the network.")
        if (port.isNotEmpty() && port !in setOf("80", "443")) signals += ScamSignal("port", ScamLevel.INFO, "Unusual port", "The link names port $port. Ordinary websites rarely do.")
        val file = path.substringBefore('?').substringBefore('#').lowercase()
        if (file.endsWith(".apk") || file.endsWith(".xapk") || file.endsWith(".apks")) signals += ScamSignal("apk", ScamLevel.WARNING, "Downloads an Android app",
            "This link downloads an app file. Installing apps sent in messages is a common way phones get taken over. Install apps only from a store you trust.")

        signals += scriptSignals(ascii, unicode)
        if (registrable != null) signals += brandSignals(ascii, unicode, registrable)
        if (registrable != null && ascii.removeSuffix(registrable).count { it == '.' } >= 4) signals += ScamSignal("deep_subdomain", ScamLevel.INFO, "Very long address",
            "The address has many parts before ${iso(registrable)}. Long addresses can push the real site name out of view.")
        return LinkReport(original, scheme, ascii, unicode, registrable, signals)
    }

    private fun userInfoSignal(userInfo: String, target: String) = ScamSignal("userinfo", ScamLevel.WARNING, "The start of the address is a decoy",
        "Everything before the @ sign (${iso(userInfo.take(60))}) is ignored by browsers. This link really goes to ${iso(target)}.")

    private fun scriptSignals(ascii: String, unicode: String): List<ScamSignal> {
        if (ascii == unicode) return emptyList()
        val out = mutableListOf<ScamSignal>()
        val labels = unicode.split('.')
        val mixed = labels.any { scripts(it).size > 1 }
        val imitates = labels.any { label -> scripts(label).let { s -> s.isNotEmpty() && s.all { it == Character.UnicodeScript.CYRILLIC || it == Character.UnicodeScript.GREEK } } && label.all { it in confusables || !it.isLetter() } }
        when {
            mixed -> out += ScamSignal("mixed_script", ScamLevel.WARNING, "Mixes alphabets",
                "The address ${iso(unicode)} mixes letters from different alphabets, a common way to imitate a familiar name. Its real form is ${iso(ascii)}.")
            imitates -> out += ScamSignal("lookalike_letters", ScamLevel.WARNING, "Letters that imitate Latin ones",
                "${iso(unicode)} is written with Cyrillic or Greek letters that look like English ones. Its real form is ${iso(ascii)}.")
            else -> out += ScamSignal("idn", ScamLevel.INFO, "International address",
                "This address uses non-Latin letters (${iso(unicode)}), which many legitimate sites do, including Arabic ones. Its encoded form is ${iso(ascii)}.")
        }
        return out
    }

    private fun scripts(label: String): Set<Character.UnicodeScript> = label.codePoints().toArray().map { Character.UnicodeScript.of(it) }
        .filter { it != Character.UnicodeScript.COMMON && it != Character.UnicodeScript.INHERITED }.toSet()

    /** Collapses look-alike characters so "paypa1", "pаypal" (Cyrillic а) and "rnicrosoft" compare equal to the real names. */
    fun skeleton(label: String): String {
        val sb = StringBuilder()
        for (c in label.lowercase()) {
            val m = confusables[c] ?: c
            sb.append(when (m) { '0' -> 'o'; '1', 'i', '|', '!' -> 'l'; '3' -> 'e'; '4', '@' -> 'a'; '5', '$' -> 's'; '7' -> 't'; '-', '_' -> null; else -> m } ?: "")
        }
        return sb.toString().replace("rn", "m").replace("vv", "w")
    }

    private fun brandSignals(ascii: String, unicode: String, registrable: String): List<ScamSignal> {
        val out = mutableListOf<ScamSignal>()
        val regLabel = registrable.substringBefore('.')
        val regUnicodeLabel = (try { IDN.toUnicode(regLabel, IDN.ALLOW_UNASSIGNED) } catch (_: Exception) { regLabel })
        val sub = ascii.removeSuffix(registrable).trimEnd('.')
        for (brand in brands) {
            if (isOfficial(brand, registrable)) continue
            val tokens = regUnicodeLabel.split('-')
            for (key in brand.keys) {
                val keySkeleton = skeleton(key)
                val labelSkeleton = skeleton(regUnicodeLabel)
                val signal = when {
                    regLabel == key -> ScamSignal("brand_domain", ScamLevel.CAUTION, "Uses ${brand.name}'s name on another ending",
                        "${iso(registrable)} uses the ${brand.name} name with an unusual ending. ${known(brand)}.")
                    labelSkeleton == keySkeleton || tokens.any { it != key && skeleton(it) == keySkeleton } -> ScamSignal("lookalike", ScamLevel.WARNING, "Imitates ${brand.name}",
                        "${iso(unicode)} is made to look like ${brand.name} by swapping similar-looking characters. It is not ${brand.name}'s address.")
                    key in tokens -> ScamSignal("brand_in_domain", ScamLevel.WARNING, "Puts ${brand.name}'s name in another site",
                        "${iso(registrable)} contains the name ${brand.name} but is a different site. ${known(brand)}.")
                    // Joined names ("paypalsecure") are common in scams but also in unrelated names, so this is only a caution.
                    key.length >= 5 && labelSkeleton.startsWith(keySkeleton) -> ScamSignal("brand_prefix", ScamLevel.CAUTION, "Starts with ${brand.name}'s name",
                        "${iso(registrable)} starts with the name ${brand.name} but is not an address Tessiv knows ${brand.name} uses.")
                    key.length >= 6 && editDistance(labelSkeleton, keySkeleton) == 1 -> ScamSignal("near_brand", ScamLevel.CAUTION, "Looks similar to ${brand.name}",
                        "${iso(registrable)} differs from ${brand.name}'s name by one character.")
                    sub.split('.', '-').any { it == key || it == brand.official.first().substringBefore('.') } -> ScamSignal("deceptive_subdomain", ScamLevel.WARNING, "${brand.name}'s name is only a prefix",
                        "The address starts with \"$key\", but the site it really goes to is ${iso(registrable)}. Anyone can put any name in front of their own site.")
                    else -> null
                }
                if (signal != null) { out += signal; break }
            }
        }
        return out.distinctBy { it.id to it.title }
    }

    private fun known(brand: Brand) = if (brand.official.size == 1) "${brand.name}'s known address is ${iso(brand.official.first())}"
        else "${brand.name}'s known addresses include ${brand.official.take(2).joinToString(" and ") { iso(it) }}"

    private fun editDistance(a: String, b: String): Int {
        if (kotlin.math.abs(a.length - b.length) > 1) return 2
        val dp = IntArray(b.length + 1) { it }
        for (i in 1..a.length) {
            var prev = dp[0]; dp[0] = i
            for (j in 1..b.length) {
                val tmp = dp[j]
                dp[j] = minOf(dp[j] + 1, dp[j - 1] + 1, prev + if (a[i - 1] == b[j - 1]) 0 else 1)
                prev = tmp
            }
        }
        return dp[b.length]
    }
}
