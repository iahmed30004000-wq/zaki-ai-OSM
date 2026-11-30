(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,772382,580860,573474,e=>{"use strict";var t=e.i(456420);let a=(0,t.default)("eye",[["path",{d:"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",key:"1nclc0"}],["circle",{cx:"12",cy:"12",r:"3",key:"1v7zrd"}]]);e.s(["Eye",0,a],772382);let r=(0,t.default)("eye-off",[["path",{d:"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",key:"ct8e1f"}],["path",{d:"M14.084 14.158a3 3 0 0 1-4.242-4.242",key:"151rxh"}],["path",{d:"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",key:"13bj9a"}],["path",{d:"m2 2 20 20",key:"1ooewy"}]]);e.s(["EyeOff",0,r],580860);let i=(0,t.default)("trash-2",[["path",{d:"M10 11v6",key:"nco0om"}],["path",{d:"M14 11v6",key:"outv1u"}],["path",{d:"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",key:"miytrc"}],["path",{d:"M3 6h18",key:"d0wm0j"}],["path",{d:"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",key:"e791ji"}]]);e.s(["Trash2",0,i],573474)},515281,360375,724471,515745,955119,480168,434507,889343,e=>{"use strict";var t=e.i(456420);let a=(0,t.default)("pencil",[["path",{d:"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",key:"1a8usu"}],["path",{d:"m15 5 4 4",key:"1mk7zo"}]]);e.s(["Pencil",0,a],515281);let r=(0,t.default)("copy-plus",[["line",{x1:"15",x2:"15",y1:"12",y2:"18",key:"1p7wdc"}],["line",{x1:"12",x2:"18",y1:"15",y2:"15",key:"1nscbv"}],["rect",{width:"14",height:"14",x:"8",y:"8",rx:"2",ry:"2",key:"17jyea"}],["path",{d:"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",key:"zix9uf"}]]);e.s(["CopyPlus",0,r],360375);let i=(0,t.default)("clipboard-copy",[["rect",{width:"8",height:"4",x:"8",y:"2",rx:"1",ry:"1",key:"tgr4d6"}],["path",{d:"M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",key:"4jdomd"}],["path",{d:"M16 4h2a2 2 0 0 1 2 2v4",key:"3hqy98"}],["path",{d:"M21 14H11",key:"1bme5i"}],["path",{d:"m15 10-4 4 4 4",key:"5dvupr"}]]);e.s(["ClipboardCopy",0,i],724471);let o=(0,t.default)("clipboard-paste",[["path",{d:"M11 14h10",key:"1w8e9d"}],["path",{d:"M16 4h2a2 2 0 0 1 2 2v1.344",key:"1e62lh"}],["path",{d:"m17 18 4-4-4-4",key:"z2g111"}],["path",{d:"M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.793-1.113",key:"bjbb7m"}],["rect",{x:"8",y:"2",width:"8",height:"4",rx:"1",key:"ublpy"}]]);e.s(["ClipboardPaste",0,o],515745);var l=e.i(6215),s=e.i(171747),n=e.i(681307);let d=["problemSolution","usVsThem","ugc","theHack","mechanism","transformation","offerFirst","quiz","origin","objections"],c=["cold","warm","hot","hesitant"],p=["levantine","egyptian","hassaniya","msa"],h=Object.freeze({levantine:"شامية",egyptian:"مصرية",hassaniya:"حسانية",msa:"فصحى مبسّطة"}),m=Object.freeze({deliveredCount:{module:"store-facts",export:"bestSellers"},boughtTogether:{module:"store-facts",export:"boughtTogether"},evidencedWas:{module:"price-honesty",export:"evidencedWasPrices"},verifiedRating:null,repeatRate:null});Object.keys(m).filter(e=>m[e]);let u=n.z.object({key:n.z.string().trim().regex(/^[a-z][a-zA-Z0-9]{1,29}$/,"المعرّف حروف لاتينية ويبدأ بحرف صغير"),label:n.z.string().trim().min(2).max(40),purpose:n.z.string().trim().min(10).max(160),avoid:n.z.string().trim().min(10).max(160),example:n.z.string().trim().min(3).max(600),max:n.z.number().int().min(8).max(600),at:n.z.number().int().min(0).max(13),field:n.z.string().trim().regex(/^[a-z][a-zA-Z0-9]{1,23}(\.\d{1,2}\.[a-z][a-zA-Z0-9]{1,23})?$/,"الحقل اسمٌ، أو اسمُ قائمةٍ ورقمُ صفٍّ واسمُ عمود مثل points.0.when"),required:n.z.boolean().default(!0),mayContainDigits:n.z.boolean().default(!1)}).strict();n.z.partialRecord(n.z.enum(p),n.z.string());let f=n.z.object({everyNSections:n.z.number().int().min(0).max(6),stickyOnMobile:n.z.literal(!0)}).strict(),x=n.z.object({priceWithOffer:n.z.literal(!0),orderButton:n.z.literal(!0),codLine:n.z.literal(!0),trust:n.z.string().refine(e=>null!=m[e],{message:"دليلٌ لا يخدمه محرّك الحقائق"})}).strict(),g=n.z.object({id:n.z.string().trim().regex(/^[a-z][a-z0-9-]{1,23}$/),name:n.z.string().trim().min(2).max(40),forWhom:n.z.string().trim().min(8).max(80),adFramework:n.z.enum(d),temperature:n.z.enum(c),length:n.z.enum(["short","medium","long"]),sequence:n.z.array(n.z.enum(Object.keys(s.SECTION_LABEL))).min(3).max(14),heroKind:n.z.string().trim().min(2).max(24),slots:n.z.array(u).min(1).max(24),ctaRhythm:f,proofAt:n.z.array(n.z.number().int().min(0).max(13)).min(1).max(5),proofKinds:n.z.array(n.z.string()).min(1).max(5),firstScreen:x}).strict().superRefine((e,t)=>{let a=(e,a=[])=>t.addIssue({code:"custom",message:e,path:a});for(let t of(e.sequence.includes("form")||a("بنية بلا نموذج طلب — الصفحة هدفها واحد وهو الطلب",["sequence"]),e.sequence.includes("sticky")||a("زر الطلب الثابت مطلوب بكل بنية",["sequence"]),e.sequence.includes("footer")||a("التذييل القانوني مطلوب — بدونه لا تقبل المنصّات الإعلان",["sequence"]),"hero"!==e.sequence[0]&&a("البنية تبدأ بالبطل — الزائر وصل من إعلان ولا يبحث عن البداية",["sequence",0]),["hero","form","footer","sticky"]))e.sequence.filter(e=>e===t).length>1&&a(`\xab${s.SECTION_LABEL[t]}\xbb مرّة واحدة في الصفحة`,["sequence"]);for(let t of e.proofKinds)void 0===m[t]?a(`دليلٌ غير معروف: ${t}`,["proofKinds"]):null===m[t]&&a(`دليلٌ لا يخدمه شيء بعد: ${t}`,["proofKinds"]);for(let t of e.proofAt)t>=e.sequence.length&&a("موضع دليل خارج التسلسل",["proofAt"]);let r=e.slots.map(e=>e.key);new Set(r).size!==r.length&&a("خانتان بنفس المعرّف",["slots"]);let i=e.slots.map(e=>`${e.at}.${e.field}`);for(let[t,r]of(new Set(i).size!==i.length&&a("خانتان تكتبان نفس الحقل من نفس القسم",["slots"]),e.slots.entries()))r.mayContainDigits&&r.max<=40&&a("خانة قصيرة تقبل أرقاماً — هنا يُكتب الادّعاء",["slots",t,"mayContainDigits"]),[...r.example].length>r.max&&a(`المثال أطول من حدّ الخانة (${[...r.example].length} > ${r.max})`,["slots",t,"example"]),r.at>=e.sequence.length?a("خانة تشير إلى قسم خارج التسلسل",["slots",t,"at"]):r.at>=0&&["sticky","footer"].includes(e.sequence[r.at])&&a("خانة تكتب في الأثاث الثابت — الزر العائم والتذييل ليسا نصّ البائع",["slots",t,"at"]),!r.mayContainDigits&&/[0-9٠-٩]/.test(r.example)&&a("المثال فيه رقم وخانته لا تقبل الأرقام",["slots",t,"example"]);let o=["sticky","footer"],l=e.sequence.filter(e=>!o.includes(e)).length,n={short:[3,6],medium:[6,9],long:[8,12]}[e.length];(l<n[0]||l>n[1])&&a(`بنية \xab${e.length}\xbb بـ${l} أقسام محتوى — الطول والتسلسل لا يتفقان`,["length"])});function b(e){let t=g.safeParse(e);if(!t.success){let a=e?.id??"?";throw Error(`بنية \xab${a}\xbb لا تحترم العقد: ${t.error.issues.map(e=>e.message).join(" · ")}`)}return t.data}function y(e,t){return e&&(e[t]?.trim()||e.msa?.trim())||""}function w(e){let t=s.landingSectionSchema.safeParse(e);return t.success?t.data:e}Object.freeze({comparison:"جدول «منتجنا / البدائل» — «نحن مقابل هم»",timeline:"خط زمني: الأسبوع الأول · الثالث · الثامن — «رحلة التحوّل»",quiz:"ثلاثة أسئلة بضغطة ثم التوصية — «الاختبار»",objections:"«ممكن تكون عم تفكر…» × خمسة اعتراضات وجوابها",mechanism:"رسم كيف يشتغل، والمكوّنات وما يفعله كل واحد — «العلم خلفه»"}),e.s(["AD_FRAMEWORKS",0,d,"DIALECTS",0,p,"DIALECT_LABEL",0,h,"VISITOR_TEMPERATURES",0,c,"copyIn",0,y,"fillMissingFields",0,w,"shippedStructure",0,b,"structureToSections",0,function(e,t,a,r){let i=e.sequence.map(e=>r(e)),o=new Set;for(let r of e.slots){let e=i[r.at];if(!e)continue;let l=y(t[r.key],a);if(!l)continue;let s=[...l].slice(0,r.max).join("");o.add(r.at);let[n,d,c]=r.field.split(".");if(void 0===d){e[n]=s;continue}let p=Array.isArray(e[n])?e[n]:[],h=Number(d);for(;p.length<=h;)p.push({});p[h]={...p[h],[c]:s},e[n]=p}return i.map((e,t)=>o.has(t)?w(e):e)}],955119);let v=b({id:"problem-solution",name:"المشكلة ← الحل",forWhom:"زائر بارد شاف إعلاناً يعرض مشكلته",adFramework:"problemSolution",temperature:"cold",length:"medium",sequence:["hero","text","text","text","text","reviews","offers","form","sticky","footer"],heroKind:"problem",slots:[{key:"heroTitle",label:"عنوان البطل",purpose:"يكرّر خطّاف الإعلان بنفس الكلمات — الزائر يتعرّف على نفسه بأول سطر",avoid:"لا رقم كادّعاء، ولا وعد بالشفاء، ولا اسم علامة منافسة",example:"تعبان من وجع ضهرك كل صبح؟",max:40,at:0,field:"headline"},{key:"heroSub",label:"سطر تحت العنوان",purpose:"يسمّي المشكلة بدقّة أكثر، ويُلمّح أنّ لها حلاً — بلا بيع بعد",avoid:"لا تبدأ بالبيع هنا، ولا تذكر السعر — السعر في العرض",example:"مش لازم تعيش معه. في طريقة أبسط ممّا جرّبت.",max:90,at:0,field:"subheadline"},{key:"whyItHurts",label:"ليش المشكلة بتتعب",purpose:"يشرح كلفة المشكلة اليومية بلغة الزائر — نوم، شغل، أولاد",avoid:"لا تخويف ولا ذكر أمراض ولا إحصاءات مخترعة",example:"بتقوم تعبان، بتقعد بالشغل مش مركّز، وبآخر النهار ما بقي فيك تلعب مع ولادك.",max:320,at:1,field:"body"},{key:"whatFailed",label:"المحاولات الفاشلة",purpose:"يسمّي ما جرّبه الزائر وليش ما نفع — يبني الثقة بالاعتراف",avoid:"لا تذمّ منتجاً باسمه، ولا تقل إنّ كلّ شي غيرك غش",example:"جرّبت المسكّنات، بتريّح ساعتين وبترجع. وجرّبت الكمّادات، بتريّح وإنت قاعد بس.",max:320,at:2,field:"body"},{key:"theSolution",label:"الحل",purpose:"يقدّم المنتج كجواب على ما سبق بالضبط، بجملة واحدة واضحة",avoid:"لا وعد بنتيجة بوقت محدّد، ولا كلمة «يشفي» ولا «مضمون 100٪»",example:"حزام بيسند أسفل الضهر وإنت واقف وقاعد، فالعضلة بترتاح وهي شغّالة.",max:200,at:3,field:"body"},{key:"howItWorks",label:"كيف بيشتغل",purpose:"ثلاث خطوات على الأكثر، كل وحدة فعل يقدر الزائر يتخيّله",avoid:"لا شرح علمي طويل — من يريد التفصيل عنده الأسئلة الشائعة",example:"بتلبسه فوق الأواعي، بتظبط الشدّ مرة وحدة، وبتنساه.",max:240,at:4,field:"body"}],ctaRhythm:{everyNSections:3,stickyOnMobile:!0},proofAt:[5],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),k=b({id:"offer-first",name:"العرض أولاً",forWhom:"زائر ساخن جاي من إعلان عرض — يعرف المنتج وبدّو السعر",adFramework:"offerFirst",temperature:"hot",length:"short",sequence:["hero","offers","text","reviews","urgency","form","sticky","footer"],heroKind:"offer",slots:[{key:"heroTitle",label:"عنوان البطل",purpose:"يقول العرض نفسه الذي وعد به الإعلان، بنفس صياغته",avoid:"لا تخالف ما قاله الإعلان — الزائر جاي على وعد محدّد",example:"قطعتين بسعر وحدة، لليوم",max:40,at:0,field:"headline"},{key:"heroSub",label:"سطر تحت العنوان",purpose:"يقول باختصار شو المنتج، لمن نسي أو وصل من إعلان صورة",avoid:"لا تشرح المنتج هنا — سطر واحد وبس",example:"حزام سند الضهر، مقاس واحد بيناسب الكل.",max:90,at:0,field:"subheadline"},{key:"whyShort",label:"ليش المنتج — باختصار",purpose:"ثلاث فوائد قصيرة لمن يحتاج تأكيداً أخيراً قبل الطلب",avoid:"لا تعيد بيع المنتج من الصفر — الزائر شبه مقتنع",example:"بيسند وإنت واقف، ما بيبيّن تحت الأواعي، وبينغسل بالغسّالة.",max:240,at:2,field:"body"},{key:"urgencyLine",label:"سطر الإلحاح",purpose:"يقول بصدق لمتى العرض — الوقت من انتهاء حقيقي والمخزون من الجرد",avoid:"لا عدّاد يرجع يبلّش مع التحديث، ولا «آخر قطعة» وهي مش آخر قطعة",example:"العرض لنهاية الأسبوع، وبعدها بيرجع السعر العادي.",max:120,at:4,field:"text"}],ctaRhythm:{everyNSections:2,stickyOnMobile:!0},proofAt:[3],proofKinds:["deliveredCount","evidencedWas"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),j=b({id:"origin",name:"القصة",forWhom:"زائر بارد — الثقة تُبنى من الجذور قبل البيع",adFramework:"origin",temperature:"cold",length:"long",sequence:["hero","text","text","text","gallery","faq","reviews","offers","form","sticky","footer"],heroKind:"story",slots:[{key:"heroTitle",label:"عنوان البطل",purpose:"جملة من القصة نفسها — ليست شعاراً ولا وصفاً للمنتج",avoid:"لا تخترع قصة. إن لم تكن حقيقية فاستعمل بنية ثانية.",example:"جدّتي كانت تعملُه بإيدها",max:40,at:0,field:"headline"},{key:"heroSub",label:"سطر تحت العنوان",purpose:"يربط القصة بالمنتج في سطر، بلا بيع",avoid:"لا سعر ولا عرض هنا — القارئ ما زال في أول القصة",example:"نفس الوصفة، بس صرنا نعبّيها بشكل بيضل محافظ عليها.",max:90,at:0,field:"subheadline"},{key:"whereFrom",label:"من وين إجا المنتج",purpose:"المكان والناس والزمن — تفاصيل يقدر القارئ يتحقّق منها",avoid:"لا ادّعاء بشهادة أو جائزة بلا ورقة، ولا «سر توارثته الأجيال»",example:"من بيت بريف حمص، كانت الخلطة تتعمل كل خريف وتتوزّع على الجيران.",max:420,at:1,field:"body"},{key:"whyWeMadeIt",label:"ليش صنعناه",purpose:"السبب الذي دفع صاحب المتجر — شخصي ومحدّد",avoid:"لا «رسالتنا أن نغيّر العالم» — جملة لا يصدّقها أحد",example:"لمّا خلصت كمية جدّتي، دوّرنا بالسوق وما لقينا شي قريب، فقرّرنا نعملها.",max:420,at:2,field:"body"},{key:"ingredients",label:"المكوّنات",purpose:"ماذا فيه وماذا يفعل كلٌّ منها — بلغة بسيطة",avoid:"لا ادّعاء علاجي لأيّ مكوّن، ولا نسبة مئوية بلا تحليل",example:"زيت زيتون للترطيب، شمع عسل ليثبّت، وزيت لوز للرائحة.",max:420,at:3,field:"body"}],ctaRhythm:{everyNSections:4,stickyOnMobile:!0},proofAt:[6],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),z=Object.freeze([v,b({id:"us-vs-them",name:"نحن مقابل هم",forWhom:"زائر دافئ يقارن قبل أن يطلب",adFramework:"usVsThem",temperature:"warm",length:"medium",sequence:["hero","comparison","text","reviews","offers","form","sticky","footer"],heroKind:"contrast",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"يسمّي الفرق الذي يهمّ المشتري، لا اسم المنتج",avoid:"لا تذكر علامة منافسة باسمها — المقارنة بالصفات لا بالأسماء",example:"الفرق إنّه بينشف بدقيقة"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يعد بأنّ المقارنة تحت هذا السطر، فيدفع للنزول",avoid:"لا تبدأ بالسعر — المشتري ما زال يقارن",example:"شوف الفرق بنفسك، صف بصف."},{key:"tableTitle",label:"عنوان الجدول",at:1,field:"title",max:60,purpose:"يؤطّر الجدول كمقارنة عادلة لا كهجوم",avoid:"لا «الأفضل بالسوق» ولا «الوحيد الذي» — ادّعاء لا يُتحقَّق منه",example:"نفس السعر، شو بيفرق؟"},{key:"row1Aspect",label:"الفرق الأول — الوجه",at:1,field:"rows.0.aspect",max:40,purpose:"الشيء الذي يقارنه الزبون أول ما يمسك الاثنين",avoid:"لا تقارن بما لا يُرى ولا يُجرَّب",example:"الإحساس على البشرة"},{key:"row1Ours",label:"الفرق الأول — عندنا",at:1,field:"rows.0.ours",max:60,purpose:"وصف قصير يقدر يتأكّد منه بنفسه",avoid:"لا مبالغة — جملة يكذّبها الاستعمال تُفقد الباقي",example:"يمتصّ بدقيقة"},{key:"row1Theirs",label:"الفرق الأول — البدائل",at:1,field:"rows.0.theirs",max:60,purpose:"ما يحصل عادةً مع غيره، بلا تسمية أحد",avoid:"لا اسم علامة، ولا «كلّهم غش»",example:"طبقة دهنيّة بتبقى"},{key:"row2Aspect",label:"الفرق الثاني — الوجه",at:1,field:"rows.1.aspect",max:40,purpose:"وجه ثانٍ مختلف عن الأول، لا إعادة صياغته",avoid:"لا تكرّر الفرق الأول بكلمات ثانية",example:"الرائحة"},{key:"row2Ours",label:"الفرق الثاني — عندنا",at:1,field:"rows.1.ours",max:60,purpose:"الحقيقة كما هي، حتى لو كانت «بلا»",avoid:"لا تحوّل غياب شيء إلى ادّعاء",example:"بلا عطر مضاف"},{key:"row2Theirs",label:"الفرق الثاني — البدائل",at:1,field:"rows.1.theirs",max:60,purpose:"المقابل الشائع، بلا تحقير",avoid:"لا تصف رائحة منتج بعينه — الوصف للعادة لا لعلامة",example:"عطر قوي"},{key:"row3Aspect",label:"الفرق الثالث — الوجه",at:1,field:"rows.2.aspect",max:40,purpose:"الوجه الذي يقرّر عنده الزبون عادةً",avoid:"لا تجعله السعر — السعر في العروض",example:"الكمّية"},{key:"row3Ours",label:"الفرق الثالث — عندنا",at:1,field:"rows.2.ours",max:60,purpose:"ما يحصل عليه فعلاً",avoid:"لا تعد بما لا تضمنه كلّ علبة",example:"يكفي شهرين"},{key:"row3Theirs",label:"الفرق الثالث — البدائل",at:1,field:"rows.2.theirs",max:60,purpose:"المعتاد في السوق",avoid:"لا تخترع رقماً لغيرك — اكتب ما تعرفه لا ما تظنّه",example:"ثلاثة أسابيع"},{key:"whyTheDifference",label:"ليش الفرق",at:2,field:"body",max:320,purpose:"يشرح سبب الفرق بشيء يقدر المشتري يتحقّق منه — خامة أو طريقة صنع",avoid:"لا تقل إنّ غيرك غشّ؛ قل ما تفعله أنت ولماذا",example:"منستعمل زبدة شيا بدل زيوت معدنية، فالملمس أخف والامتصاص أسرع."}],ctaRhythm:{everyNSections:3,stickyOnMobile:!0},proofAt:[3],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),b({id:"ugc",name:"شهادات الناس",forWhom:"زائر بارد إلى دافئ من إعلان بصوت زبون",adFramework:"ugc",temperature:"cold",length:"short",sequence:["hero","reviews","trust","offers","form","sticky","footer"],heroKind:"testimonial",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"جملة من كلام زبون حقيقي، بصياغته هو",avoid:"لا تكتب شهادة من عندك. إن لم تكن حقيقية فاستعمل بنية ثانية.",example:"ما توقّعت يفرق هالقد"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يقول من قالها ومن أين، بلا اسم كامل",avoid:"لا تنشر اسماً كاملاً ولا رقماً ولا صورةً بلا إذن صاحبها",example:"أم محمد — عمّان، طلبت الشهر الماضي"},{key:"reviewsTitle",label:"عنوان الآراء",at:1,field:"title",max:60,purpose:"يقول إنّ ما تحته كلام مشترين، لا كلام المتجر",avoid:"لا «آراء عملائنا السعداء» — صياغة تقرأ كإعلان",example:"شو حكوا الناس"}],ctaRhythm:{everyNSections:2,stickyOnMobile:!0},proofAt:[1,2],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),b({id:"the-hack",name:"الاكتشاف",forWhom:"زائر بارد يحبّ يعرف الطريقة الأبسط",adFramework:"theHack",temperature:"cold",length:"medium",sequence:["hero","text","text","mechanism","reviews","offers","form","sticky","footer"],heroKind:"discovery",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"يقدّم الاكتشاف كملاحظة بسيطة، لا كسرّ",avoid:"لا «سرّ ما بدهم إياك تعرفه» ولا وعد مبالغ — فضول صادق فقط",example:"الخطأ إنّك بتحطّه ع بشرة ناشفة"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يلمّح إلى أنّ التصحيح بسيط ومجاني في خطوة",avoid:"لا تبِع هنا — الزائر ما زال فضولياً",example:"التعديل بياخد ثانيتين وبيفرق."},{key:"whatWasWrong",label:"شو كان غلط",at:1,field:"body",max:320,purpose:"يسمّي العادة الشائعة ولماذا تضيّع الفائدة",avoid:"لا تسخر من القارئ — هو يفعلها، وهي عادة معقولة",example:"أغلبنا بيحطّه بعد ما توصل البشرة تنشف، وقتها بيكون أغلب الماء راح."},{key:"simplerWay",label:"الطريقة الأبسط",at:2,field:"body",max:320,purpose:"الخطوة المصحّحة، بجملتين على الأكثر",avoid:"لا تعِد بنتيجة بوقت محدّد",example:"حطّه والبشرة لسا رطبة من الغسيل، فبيحبس الماء مكانه."}],ctaRhythm:{everyNSections:3,stickyOnMobile:!0},proofAt:[4],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),b({id:"mechanism",name:"العلم خلفه",forWhom:"زائر دافئ يقتنع بالفهم لا بالوعد",adFramework:"mechanism",temperature:"warm",length:"long",sequence:["hero","mechanism","text","faq","reviews","trust","offers","form","sticky","footer"],heroKind:"mechanism",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"يسمّي الآلية في جملة يفهمها غير المتخصّص",avoid:"لا مصطلح علمي بلا شرح، ولا ادّعاء علاجي",example:"بيحبس الماء، ما بيضيف ماء"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يعِد بشرح كامل تحت، فيستحقّ الصفحة الطويلة",avoid:"لا تبالغ بالدقّة — ادّعاءات متواضعة ومحدّدة",example:"تحت بتلاقي كل مكوّن وشو بيعمل بالضبط."},{key:"mechanismTitle",label:"عنوان الآلية",at:1,field:"title",max:60,purpose:"يؤطّر الخطوات كشرح لا كبيع",avoid:"لا «تقنية ثورية» ولا «براءة اختراع» بلا ورقة",example:"كيف بيشتغل، خطوة خطوة"},{key:"step1Title",label:"الخطوة الأولى — الفعل",at:1,field:"steps.0.title",max:24,purpose:"فعل واحد يتخيّله الزائر",avoid:"لا مصطلح علمي في العنوان",example:"يملأ"},{key:"step1Text",label:"الخطوة الأولى — الشرح",at:1,field:"steps.0.text",max:120,purpose:"جملة تشرح الفعل بلغة يومية",avoid:"لا شرح طويل — التفصيل في الأسئلة الشائعة",example:"بيسدّ الفراغ بين خلايا السطح"},{key:"step2Title",label:"الخطوة الثانية — الفعل",at:1,field:"steps.1.title",max:24,purpose:"الفعل الذي يلي الأول منطقياً",avoid:"لا تكرّر الفعل الأول",example:"يمسك"},{key:"step2Text",label:"الخطوة الثانية — الشرح",at:1,field:"steps.1.text",max:120,purpose:"ماذا يحصل بعد الأولى",avoid:"لا وعد بنتيجة هنا — هذا شرح لا بيع",example:"بيحبس الماء داخل الطبقة"},{key:"step3Title",label:"الخطوة الثالثة — الفعل",at:1,field:"steps.2.title",max:24,purpose:"الفعل الذي يُغلق الشرح",avoid:"لا «يشفي» ولا «يعالج»",example:"يحمي"},{key:"step3Text",label:"الخطوة الثالثة — الشرح",at:1,field:"steps.2.text",max:120,purpose:"ما الذي يمنعه من الرجوع",avoid:"لا ادّعاء طبّي",example:"بيمنع الجفاف من الهواء"},{key:"ing1Name",label:"المكوّن الأول — الاسم",at:1,field:"ingredients.0.name",max:40,purpose:"اسم يعرفه الزبون أو يقدر يبحث عنه",avoid:"لا نسبة مئوية — الكتلة ترفضها",example:"سيراميد"},{key:"ing1Does",label:"المكوّن الأول — شو بيعمل",at:1,field:"ingredients.0.does",max:80,purpose:"وظيفته بجملة، لا تركيبه",avoid:"لا نسبة مئوية ولا «المكوّن النشط الأقوى»",example:"بيرمّم الحاجز"},{key:"ing2Name",label:"المكوّن الثاني — الاسم",at:1,field:"ingredients.1.name",max:40,purpose:"مكوّن ثانٍ له دور مختلف",avoid:"لا تعدّد مكوّنات بلا دور لكلّ واحد",example:"جليسرين"},{key:"ing2Does",label:"المكوّن الثاني — شو بيعمل",at:1,field:"ingredients.1.does",max:80,purpose:"دوره، ولماذا هو مع الأول",avoid:"لا تقل إنّه يضاعف أثر الأول — هذا ادّعاء لا وصف",example:"بيسحب الماء وبيثبّته"},{key:"honestLimits",label:"حدود الوعد",at:2,field:"body",max:320,purpose:"يقول بصراحة ما لا يفعله المنتج — وهذا ما يجعل الباقي مصدَّقاً",avoid:"لا تُخفِ الحدّ. القارئ الذي يكتشفه لاحقاً يرجع المنتج.",example:"ما بيعالج حساسية ولا بيبدّل علاج الطبيب. بيرطّب، وبيعمل هذا منيح."}],ctaRhythm:{everyNSections:4,stickyOnMobile:!0},proofAt:[4,5],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),b({id:"transformation",name:"رحلة التحوّل",forWhom:"زائر دافئ بدّه يعرف شو بيصير مع الوقت",adFramework:"transformation",temperature:"warm",length:"medium",sequence:["hero","timeline","text","reviews","offers","form","sticky","footer"],heroKind:"outcome",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"النتيجة كما يصفها مستخدم، لا كما يصفها إعلان",avoid:"لا وعد بمدّة محدّدة في العنوان — المدّة في الخط الزمني",example:"بشرة ما بتشدّ بعد الغسيل"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يمهّد للخطّ الزمني ويصدق بأنّ التغيّر تدريجي",avoid:"لا «نتيجة فورية» — وعد يكذّبه أوّل استعمال",example:"التغيّر بيجي على مراحل، وهاي المراحل."},{key:"timelineTitle",label:"عنوان الخط الزمني",at:1,field:"title",max:60,purpose:"يضع توقّعاً صادقاً قبل أن يقرأ المراحل",avoid:"لا صور قبل وبعد، ولا تلميح إليها",example:"شو بيصير أسبوع بعد أسبوع"},{key:"stage1When",label:"المرحلة الأولى — متى",at:1,field:"points.0.when",max:24,purpose:"مدّة قصيرة يقدر الزائر يتأكّد منها بنفسه",avoid:"لا تبدأ بيوم واحد — تغيّر بيوم لا يصدّقه أحد. والمدّة بالكلمات لا بالأرقام",example:"أول أسبوع"},{key:"stage1What",label:"المرحلة الأولى — ماذا يحدث",at:1,field:"points.0.what",max:120,purpose:"أصغر تغيّر حقيقي، وهو ما يبقي الزائر مستعملاً",avoid:"لا نتيجة كبيرة بأول أسبوع — هنا تُفقد الثقة",example:"الشدّ بعد الغسيل بيروح"},{key:"stage2When",label:"المرحلة الوسطى — متى",at:1,field:"points.1.when",max:24,purpose:"المدّة التي يبدأ عندها غيرُه يلاحظ",avoid:"لا تقفز شهوراً — الفجوة الكبيرة تقرأ كتهرّب",example:"الأسبوع الثالث"},{key:"stage2What",label:"المرحلة الوسطى — ماذا يحدث",at:1,field:"points.1.what",max:120,purpose:"تغيّر يراه غيرُه، لا هو وحده",avoid:"لا ذكر لحالة مرضية ولا لعلاجها",example:"البشرة بتتماسك والاحمرار بيقلّ"},{key:"stage3When",label:"المرحلة الأخيرة — متى",at:1,field:"points.2.when",max:24,purpose:"المدّة التي تستقرّ عندها النتيجة",avoid:"لا «للأبد» ولا «نهائياً»",example:"الأسبوع الثامن"},{key:"stage3What",label:"المرحلة الأخيرة — ماذا يحدث",at:1,field:"points.2.what",max:120,purpose:"الحالة التي تثبت عليها مع الاستمرار",avoid:"لا وعد بالشفاء ولا بنتيجة دائمة بلا استعمال",example:"الملمس بيستوي وبيثبت مع الاستعمال"},{key:"howToUse",label:"كيف تستخدمه",at:2,field:"body",max:320,purpose:"الاستعمال اليومي بثلاث خطوات على الأكثر — الالتزام هو ما يصنع النتيجة",avoid:"لا تعقّد الروتين؛ روتين من خمس خطوات لا يلتزم به أحد",example:"مرّة بالليل على بشرة رطبة، وبس. ما بدّه كريم ثاني فوقه."}],ctaRhythm:{everyNSections:3,stickyOnMobile:!0},proofAt:[3],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),k,b({id:"quiz",name:"الاختبار",forWhom:"زائر بارد — من يجيب نيّته أعلى ومرتجعاته أقل",adFramework:"quiz",temperature:"cold",length:"short",sequence:["hero","quiz","offers","form","sticky","footer"],heroKind:"question",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"سؤال يعرف الزائر جوابه عن نفسه فوراً",avoid:"لا سؤال بلاغي ولا سؤال جوابه واضح — يصير إعلاناً",example:"بشرتك بتشدّ بعد الغسيل؟"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يعِد بثلاث ضغطات فقط — وهذا الوعد هو ما يجعله يبدأ",avoid:"لا تطلب بريداً ولا رقماً قبل التوصية",example:"ثلاث أسئلة وبنقلّك أي واحد يناسبك."},{key:"quizTitle",label:"عنوان الاختبار",at:1,field:"title",max:60,purpose:"يؤكّد أنّ الأسئلة قصيرة وبلا تسجيل",avoid:"لا «اختبار علمي» ولا تشخيص — هذه توصية منتج",example:"ثلاثة أسئلة وبس"},{key:"q1",label:"السؤال الأول",at:1,field:"questions.0.ask",max:80,purpose:"سؤال عن حالته هو، يعرف جوابه بلا تفكير",avoid:"لا سؤال عن تشخيص ولا عن مرض",example:"كيف بشرتك آخر النهار؟"},{key:"q2",label:"السؤال الثاني",at:1,field:"questions.1.ask",max:80,purpose:"سؤال عن عادته، يضيّق التوصية",avoid:"لا سؤال يحرجه ولا يطلب رقماً",example:"بتستعمل كريم كل يوم؟"},{key:"q3",label:"السؤال الثالث",at:1,field:"questions.2.ask",max:80,purpose:"آخر سؤال، وبعده التوصية مباشرة",avoid:"لا تسأل رابعاً — الاختبار يصير استمارة",example:"في احمرار؟"},{key:"quizResult",label:"التوصية",at:1,field:"result",max:240,purpose:"يسمّي العرض المناسب ويُبقي الباقي ظاهراً — التوصية اقتراح لا قرار",avoid:"لا تُخفِ باقي العروض، ولا تقل إنّ غيرها لا يناسبه",example:"إذا كانت بتشدّ، ابدأ بالعبوة الكبيرة — بتكفي شهر وبتوصل أرخص."}],ctaRhythm:{everyNSections:2,stickyOnMobile:!0},proofAt:[2],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),j,b({id:"objections",name:"كاسر الاعتراضات",forWhom:"زائر متردّد — للمنتجات الأغلى والأجهزة",adFramework:"objections",temperature:"hesitant",length:"long",sequence:["hero","objections","text","faq","reviews","trust","offers","form","sticky","footer"],heroKind:"doubt",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"يقول أكبر اعتراض بصوت القارئ قبل أن يقوله هو",avoid:"لا تدافع في العنوان — سمِّ الشكّ فقط",example:"غالي؟ معك حق تسأل"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يعِد بأنّ كلّ شكّ تحته مكتوب ومجاب",avoid:"لا تعِد بخصم مقابل الثقة",example:"كل سؤال بيخطر ببالك، مكتوب تحت مع جوابه."},{key:"objectionsGuarantee",label:"الضمان",at:1,field:"guarantee",max:240,purpose:"يقول بالضبط ماذا يحدث إن لم يناسبه — مدّة وطريقة ومن يدفع الشحن",avoid:"لا «ضمان مدى الحياة» ولا شرط مخفيّ في سطر صغير",example:"ما ناسبك خلال أسبوع؟ منستلمه من عندك ومنرجّعلك المبلغ كامل."},{key:"doubt1",label:"الاعتراض الأول",at:1,field:"items.0.doubt",max:80,purpose:"أشيع سبب يمنع الشراء، بكلماته هو",avoid:"لا تصغّر الاعتراض ولا تسخر منه",example:"جرّبت كتير وما نفع"},{key:"answer1",label:"جواب الأول",at:1,field:"items.0.answer",max:200,purpose:"جواب يعترف أوّلاً ثم يفرّق",avoid:"لا تقل «هذا مختلف» بلا سبب يُفحص",example:"هاد بيشتغل على الحاجز نفسه، وبيبيّن بأسبوع."},{key:"doubt2",label:"الاعتراض الثاني",at:1,field:"items.1.doubt",max:80,purpose:"خوف من ضرر أو من عدم المناسبة",avoid:"لا تذكر حالة مرضية",example:"بشرتي حسّاسة"},{key:"answer2",label:"جواب الثاني",at:1,field:"items.1.answer",max:200,purpose:"جواب يعطيه طريقة يتأكّد بها بنفسه",avoid:"لا «مضمون 100٪» ولا «آمن تماماً»",example:"بلا عطر ولا كحول — جرّبيه على الساعد أول يوم."},{key:"doubt3",label:"الاعتراض الثالث",at:1,field:"items.2.doubt",max:80,purpose:"الاعتراض الأخير، وغالباً السعر",avoid:"لا تتهرّب منه — تركه يقرأ كأنّك تعرف أنّه محقّ",example:"السعر"},{key:"answer3",label:"جواب الثالث",at:1,field:"items.2.answer",max:200,purpose:"جواب يحوّل السعر إلى كلفة استعمال",avoid:"لا تقارن بسعر منافس باسمه",example:"العلبة بتكفي شهرين، فالكلفة باليوم أقلّ ممّا بتتوقّع."},{key:"specs",label:"المواصفات",at:2,field:"body",max:420,purpose:"الأرقام التي يقدر المشتري يقارنها — حجم ووزن ومدّة ومحتوى العلبة",avoid:"لا تضع رقماً لا تقدر تثبته على العلبة",example:"العبوة 50 مل، وزنها 120 غرام، وبتكفي شهر باستعمال مرّة بالليل.",mayContainDigits:!0}],ctaRhythm:{everyNSections:4,stickyOnMobile:!0},proofAt:[4,5],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}})]);e.s(["LANDING_STRUCTURES",0,z],480168);let N=[{id:"clinic",name:"عيادة",forWhom:"منتج بيحلّ مشكلة — الزائر عنده شكوى وبيدوّر على حلّ"},{id:"herbal",name:"عطّار",forWhom:"منتج طبيعي أو تراثي — القصّة أصله ومكوّناته"},{id:"trend",name:"ترند",forWhom:"منتج جمال أو شراء لحظي — الشكل والسرعة بيبيعوا"},{id:"brand",name:"علامة",forWhom:"منتج بعالم خاص — اسم لاتيني وصورة وألوان بتطلع من صورته"}];Object.freeze({views:200,pages:5}),e.s(["LANDING_FAMILIES",0,N],434507),N.map(e=>e.id),Object.freeze({lab:"clinic",pure:"clinic",herbs:"herbal",heritage:"herbal",ritual:"herbal",amber:"herbal",pulse:"trend",souq:"trend",tender:"trend",alama:"brand"});let S="الإرجاع والضمان";e.s(["lowStock",0,function(e){return"number"!=typeof e||!Number.isFinite(e)||e<=0||e>20?null:Math.floor(e)},"offersCountAr",0,function(e){return 2===e?"عرضان":e>=3&&e<=10?`${e} عروض`:`${e} عرضاً`},"trustRow",0,function(e={}){let t=[];t.push({key:"cod",title:"الدفع عند الاستلام",text:s.COD_LINE});let a=(0,l.deliveryWindowAr)(e.delivery);a&&t.push({key:"delivery",title:"مدّة التوصيل",text:a});let r=e.returns;return r&&"text"in r&&r.text.trim()?t.push({key:"returns",title:S,text:r.text.trim()}):r&&"href"in r&&r.href.trim()&&t.push({key:"returns",title:S,text:"اقرأ سياسة الاستبدال والإرجاع",href:r.href.trim()}),t}],889343)},786563,584026,367363,270904,575387,456539,e=>{"use strict";var t=e.i(456420);let a=(0,t.default)("star",[["path",{d:"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",key:"r04s7s"}]]);e.s(["Star",0,a],786563);let r=(0,t.default)("shield-check",[["path",{d:"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",key:"oel41y"}],["path",{d:"m9 12 2 2 4-4",key:"dzmm74"}]]);e.s(["ShieldCheck",0,r],584026);let i=(0,t.default)("truck",[["path",{d:"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2",key:"wrbu53"}],["path",{d:"M15 18H9",key:"1lyqi6"}],["path",{d:"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14",key:"lysw3i"}],["circle",{cx:"17",cy:"18",r:"2",key:"332jqn"}],["circle",{cx:"7",cy:"18",r:"2",key:"19iecd"}]]);e.s(["Truck",0,i],367363);let o=(0,t.default)("wallet",[["path",{d:"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1",key:"18etb6"}],["path",{d:"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4",key:"xoc0q4"}]]);e.s(["Wallet",0,o],270904);let l=(0,t.default)("phone",[["path",{d:"M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384",key:"9njp5v"}]]);e.s(["Phone",0,l],575387);let s=(0,t.default)("chevron-up",[["path",{d:"m18 15-6-6-6 6",key:"153udz"}]]);e.s(["ChevronUp",0,s],456539)},202088,551936,394119,e=>{"use strict";var t=e.i(843476),a=e.i(271645),r=e.i(689664),i=e.i(786563),o=e.i(584026),l=e.i(367363),s=e.i(270904),n=e.i(575387),d=e.i(456539),c=e.i(716327),p=e.i(772382),h=e.i(580860),m=e.i(573474),u=e.i(515281),f=e.i(360375),x=e.i(724471),g=e.i(515745),b=e.i(171747),y=e.i(889343),w=e.i(374278),v=e.i(866772),k=e.i(831581),j=e.i(164075),z=e.i(178269),N=e.i(670045),S=e.i(839177),T=e.i(267422),E=e.i(493903);function O(e){let t=e??"";return(0,v.isRich)(t)?{dangerouslySetInnerHTML:{__html:(0,v.sanitizeRich)(t)}}:{children:t}}function A({node:e}){let r={};for(let[t,a]of Object.entries(e.a??{}))r[t]=a;return a.default.createElement(e.t,r,...(e.c??[]).map((e,a)=>(0,t.jsx)(A,{node:e},a)))}function C(e,t){return e.rows.some(e=>e.cols.some(e=>e.widgets.some(t)))}function q({tpl:e,bag:r,id:i}){let o=new Set,l=e.rows.map((e,i)=>{let l=e.cols.map(e=>({col:e,nodes:e.widgets.map((e,i)=>(function(e,r,i,o){let l=a=>(0,t.jsx)("div",{className:e.cls,style:e.style,children:a},o);switch(e.k){case"heading":{if(i.has(e.slot))return null;let a=e.tag;if("price"===e.slot){if(!r.price)return null;return i.add("price"),l((0,t.jsx)(a,{className:e.hcls,style:e.hstyle,children:r.price}))}let o="headline"===e.slot?r.headline??r.title:r[e.slot];if(!o)return null;i.add(e.slot);let s=r.edit?.["headline"===e.slot&&!r.headline?"title":e.slot];return l((0,t.jsx)(a,{className:e.hcls,style:e.hstyle,"data-edit":s,...O(o)}))}case"text":{if(i.has("text")||!r.text&&!r.extra)return null;i.add("text");let a=r.text??"";return l((0,t.jsxs)("div",{className:e.tcls,style:e.tstyle,children:[a&&((0,v.isRich)(a)?(0,t.jsx)("div",{"data-edit":r.edit?.text,...O(a)}):(0,t.jsx)("p",{"data-edit":r.edit?.text,style:{whiteSpace:"pre-line"},children:a})),r.extra]}))}case"button":if(i.has("cta")||!r.cta)return null;return i.add("cta"),l((0,t.jsx)("div",{className:e.bcls,children:(0,t.jsx)(N.OrderCta,{className:e.acls,style:e.astyle,"data-edit":r.edit?.cta,children:r.cta})}));case"image":if(i.has("image"))return null;if(!r.image){if(!r.placeholders)return null;return i.add("image"),l((0,t.jsx)("div",{className:"zd-frame",children:"صورة المنتج"}))}return i.add("image"),l((0,t.jsx)("img",{src:r.image,alt:r.imageAlt??"",style:e.istyle}));case"checklist":if(i.has("lines")||!r.lines?.length)return null;return i.add("lines"),l((0,t.jsx)("ul",{style:e.ulStyle,children:r.lines.map((a,r)=>(0,t.jsxs)("li",{style:e.liStyle,children:[(0,t.jsx)("span",{style:e.markStyle,"aria-hidden":!0,children:e.mark}),(0,t.jsx)("span",{...O(a)})]},r))}));case"features":if(i.has("items")||!r.items?.length)return null;return i.add("items"),l((0,t.jsx)("div",{className:e.gcls,style:e.gstyle,children:r.items.map((a,r)=>{let i=(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)("strong",{style:e.strong,...O(a.title)}),a.text&&(0,t.jsx)("span",{style:e.span,...O(a.text)})]});return(0,t.jsxs)("div",{style:e.item,children:[(0,t.jsx)("div",{style:e.icon,"aria-hidden":!0,children:e.numbered?(0,t.jsx)("span",{className:"zd-step-n",children:r+1}):a.icon??"✓"}),(0,t.jsx)("div",{children:a.href?(0,t.jsx)("a",{href:a.href,style:{color:"inherit"},children:i}):i})]},r)})}));case"faq":if(i.has("faq")||!r.faq?.length)return null;return i.add("faq"),l((0,t.jsx)("div",{className:"accordion",children:r.faq.map((a,r)=>(0,t.jsxs)("details",{className:"zd-faq",style:e.item,children:[(0,t.jsxs)("summary",{style:e.button,children:[a.q,(0,t.jsx)("span",{className:"zd-plus",style:e.plus,"aria-hidden":!0,children:e.plusText})]}),(0,t.jsx)("div",{style:{...e.answer,whiteSpace:"pre-line"},children:a.a})]},r))}));case"cta":{let a=r.banner;if(i.has("banner")||!a||!a.title&&!a.text&&!a.body)return null;i.add("banner");let o=e.htag||"h2",s=e.photo&&r.image?{backgroundImage:`url("${r.image.replace(/["\\\n\r]/g,"")}")`}:null;return l((0,t.jsxs)("div",{className:e.boxCls,style:s?{...e.box,...s}:e.box,children:[(0,t.jsx)("span",{"aria-hidden":!0,style:e.overlay}),(0,t.jsxs)("div",{style:e.inner,children:[a.title&&(0,t.jsx)(o,{style:e.h,"data-edit":r.edit?.title,...O(a.title)}),a.text&&(0,t.jsx)("p",{style:e.p,...O(a.text)}),a.body&&(0,t.jsx)("div",{style:e.p,children:a.body}),a.cta&&(0,t.jsx)(N.OrderCta,{className:"zd-cta-a",style:e.a,children:a.cta})]})]}))}case"html":{let o=e.parts.map((e,o)=>{if("deco"===e.m)return(0,t.jsx)(A,{node:e.node},o);if("marquee"===e.m){if(i.has("marquee")||!r.marquee?.length)return null;i.add("marquee");let l=i=>(0,t.jsx)("div",{className:"mx-marquee-row","aria-hidden":i||void 0,children:r.marquee.map((r,i)=>(0,t.jsxs)(a.default.Fragment,{children:[(0,t.jsx)("span",{children:r}),(0,t.jsx)("i",{"aria-hidden":"true",children:e.sep})]},i))});return(0,t.jsx)("div",{className:e.cls,style:e.style,children:(0,t.jsxs)("div",{className:"mx-marquee-track",children:[l(!1),l(!0)]})},o)}if("topbar"===e.m)return i.has("topbar")||!r.topbar?null:(i.add("topbar"),(0,t.jsxs)("nav",{className:e.cls,style:e.style,children:[(0,t.jsx)("span",{className:"mx-topbar-brand",children:r.topbar.brand}),(0,t.jsx)(N.OrderCta,{className:"mx-topbar-cta",children:"اطلب الآن"})]},o));if("kit"===e.m){if(i.has("kit")||!r.kit||r.kit.kind!==e.kind)return null;let l=function(e,a,r){if("cascade"===e.kind){let i=a.items??[];return i.length?(0,t.jsxs)("div",{className:e.cls,style:{...e.style,"--n":String(i.length)},children:[a.title&&(0,t.jsx)("div",{className:"mx-rowhead",children:(0,t.jsx)("h2",{"data-edit":"title",...O(a.title)})}),(0,t.jsx)("div",{className:"mx-cascade-row",children:i.map((e,a)=>(0,t.jsxs)("article",{className:"mx-cascade-card mx-glow",style:{"--i":String(a),"--d":String(a-(i.length-1)/2)},children:[(0,t.jsx)("div",{className:"mx-cascade-media",children:r&&(0,t.jsx)("img",{src:r,alt:"",loading:"lazy"})}),(0,t.jsx)("span",{className:"mx-cascade-icon","aria-hidden":"true",children:"✓"}),(0,t.jsx)("h3",{...O(e.title)}),e.text&&(0,t.jsx)("p",{...O(e.text)})]},a))})]}):null}if("road"===e.kind){let r=a.items??[];return r.length?(0,t.jsxs)("div",{className:e.cls,style:e.style,children:[a.title&&(0,t.jsx)("h2",{className:"mx-road-title","data-edit":"title",...O(a.title)}),(0,t.jsxs)("ol",{className:"mx-road-list",children:[(0,t.jsx)("i",{className:"mx-road-line","aria-hidden":"true",children:(0,t.jsx)("b",{})}),r.map((e,a)=>(0,t.jsxs)("li",{className:"mx-road-step",children:[(0,t.jsx)("span",{className:"mx-road-node",children:a+1}),(0,t.jsxs)("div",{className:"mx-road-card mx-glow",children:[(0,t.jsx)("h3",{...O(e.title)}),e.text&&(0,t.jsx)("p",{...O(e.text)})]})]},a))]})]}):null}if("facts"===e.kind)return a.title||a.text||a.lines?.length?(0,t.jsxs)("div",{className:e.cls,style:e.style,children:[(0,t.jsxs)("div",{className:"mx-facts-copy",children:[a.title&&(0,t.jsx)("h2",{"data-edit":"title",...O(a.title)}),a.text&&((0,v.isRich)(a.text)?(0,t.jsx)("div",{"data-edit":"body",...O(a.text)}):(0,t.jsx)("p",{"data-edit":"body",style:{whiteSpace:"pre-line"},children:a.text})),!!a.lines?.length&&(0,t.jsx)("ul",{className:"mx-checks",children:a.lines.map((e,a)=>(0,t.jsx)("li",{...O(e)},a))})]}),!!a.rings?.length&&(0,t.jsx)("div",{className:"mx-rings",children:a.rings.map((e,a)=>(0,t.jsxs)("div",{className:"mx-ring",children:[(0,t.jsxs)("svg",{viewBox:"0 0 100 100","aria-hidden":"true",children:[(0,t.jsx)("circle",{cx:"50",cy:"50",r:"44",pathLength:1}),(0,t.jsx)("circle",{className:"mx-ring-fill",cx:"50",cy:"50",r:"44",pathLength:1})]}),(0,t.jsx)("span",{className:"mx-ring-icon","aria-hidden":"true",children:e.icon}),(0,t.jsx)("span",{className:"mx-ring-label",children:e.label})]},a))})]}):null;return null}(e,r.kit,r.image);return l&&i.add("kit"),l?(0,t.jsx)(a.default.Fragment,{children:l},o):null}return null});if(!o.some(Boolean))return null;return l(o)}}})(e,r,o,i)).filter(Boolean)})).filter(e=>e.nodes.length>0);if(!l.length)return null;let s=1===l.length&&e.cols.length>1;return(0,t.jsx)("div",{className:e.cls,children:l.map(({col:e,nodes:a},r)=>(0,t.jsx)("div",{className:e.cls,style:s?{"--bpr-w":"100"}:void 0,children:a},r))},i)}).filter(Boolean);return l.length&&["headline","title","text","items","lines","faq","banner","cta","image","price","kicker","marquee","topbar","kit"].some(e=>o.has(e))?(0,t.jsx)("section",{className:e.cls,"data-zd-role":e.role,id:i,children:e.container?(0,t.jsx)("div",{className:"container",style:e.container,children:l}):l}):null}function R({plan:e,title:a,edit:r,children:i}){if(null==i||!1===i)return null;let o=e.frame,l=o?.rows.flatMap(e=>e.cols.flatMap(e=>e.widgets)).find(e=>"heading"===e.k&&"title"===e.slot),s=o?.rows[0],n=s?.cols[0],d=(0,t.jsx)("div",{className:s?.cls??"bpr-row",children:(0,t.jsxs)("div",{className:n?.cls??"bpr-col",style:{"--bpr-w":"100"},children:[a&&l&&"heading"===l.k&&(0,t.jsx)("div",{className:l.cls,style:l.style,children:(0,t.jsx)(l.tag,{className:l.hcls,style:l.hstyle,"data-edit":r,...O(a)})}),(0,t.jsx)("div",{className:"bpr-widget zd-generic",children:i})]})});return(0,t.jsx)("section",{className:o?.cls??"bpr-section","data-zd-role":"frame",children:(0,t.jsx)("div",{className:"container",style:o?.container??void 0,children:d})})}let I={cod:"💵",delivery:"🚚",returns:"🛡️"},L=["💵","🚚","🛡️"];function F({section:e,ctx:a,plan:r,plain:i}){let{first:o}=r,l=a.placeholders,s=a=>(0,t.jsx)(R,{plan:r,title:a,edit:"title",children:i({...e,title:""})});switch(e.type){case"announcement":if(!e.text)return(0,t.jsx)(t.Fragment,{children:i(e)});if(o.announce)return(0,t.jsx)(q,{tpl:o.announce,bag:{text:e.text,edit:{text:"text"}}});if(o.topbanner)return(0,t.jsx)(q,{tpl:o.topbanner,bag:{banner:{title:e.text},image:r.heroImage}});return(0,t.jsx)(t.Fragment,{children:i(e)});case"hero":{let s=o.hero;if(!s)return(0,t.jsx)(t.Fragment,{children:i(e)});let{price:n,offerLine:d}=function(e){var a,r;let i,o,l,{selected:s,shown:n,was:d}=(a=e.offers,r=e.price,o=(i=a.find(e=>e.isDefault)??a[0]??null)?i.price:r,l=i?i.listPrice??i.compareAtPrice??null:null,{selected:i,shown:o,was:l}),c=e.minorUnit??2;return{price:n>0?(0,t.jsxs)("span",{dir:"ltr",children:[null!==d&&d>n&&(0,t.jsx)("s",{className:"zd-was",children:(0,E.moneyText)(d,e.currency,c)}),(0,E.moneyText)(n,e.currency,c)]}):null,offerLine:s&&e.offers.length>0?(0,t.jsxs)(N.OrderCta,{className:"zd-offer-line",children:[(0,t.jsx)("b",{children:s.name}),s.freeQuantity>0&&(0,t.jsxs)(t.Fragment,{children:[" +",s.freeQuantity," مجاناً"]}),e.offers.length>1&&(0,t.jsxs)(t.Fragment,{children:[" · ",(0,y.offersCountAr)(e.offers.length)," — اختر عرضك"]})]}):null}}(a),c=e.headline||a.productName,p=C(s,e=>"heading"===e.k&&"kicker"===e.slot),h=C(s,e=>"checklist"===e.k),m=(a.trust??(0,y.trustRow)()).filter(e=>"cod"!==e.key).map(e=>e.title),u=p?m:[b.COD_LINE,...m],f=!p&&!h,x=e.image||void 0,g=C(s,e=>"image"===e.k),w={kicker:p?b.COD_LINE:void 0,headline:c,text:e.subheadline||void 0,extra:d||f?(0,t.jsxs)(t.Fragment,{children:[d,f&&(0,t.jsx)("p",{className:"zd-cod",children:b.COD_LINE})]}):void 0,price:e.showPrice?n:null,cta:e.ctaText||"اطلب الآن",image:x,imageAlt:c,lines:u,placeholders:l,edit:{headline:"headline",text:"subheadline",cta:"ctaText"}},v=!g&&o.image&&(x||l)?(0,t.jsx)(q,{tpl:o.image,bag:{image:x,imageAlt:c,placeholders:l}}):null,k=o.marquee?(0,t.jsx)(q,{tpl:o.marquee,bag:{marquee:r.marquee}}):null;return(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)(q,{tpl:s,bag:w}),v,k]})}case"trust":{let r,l=(r=e.items.filter(e=>e.title)).length?r.map((e,t)=>({icon:L[t%L.length],title:e.title,text:e.text||void 0})):(a.trust??(0,y.trustRow)()).map(e=>({icon:I[e.key],title:e.title,text:e.text,href:e.href})),s=o.trust??o.features;return s?(0,t.jsx)(q,{tpl:s,bag:{items:l}}):(0,t.jsx)(t.Fragment,{children:i(e)})}case"benefits":{let a=e.items.filter(e=>e.title||e.text).map(e=>({title:e.title,text:e.text||void 0}));if(!a.length)return(0,t.jsx)(t.Fragment,{children:i(e)});if(o.features)return(0,t.jsx)(q,{tpl:o.features,bag:{title:e.title||void 0,items:a,edit:{title:"title"}}});if(r.kits.cascade)return(0,t.jsx)(q,{tpl:r.kits.cascade,bag:{kit:{kind:"cascade",title:e.title||void 0,items:a},image:r.heroImage}});if(r.zig.length){let e=r.heroImage;return(0,t.jsx)(t.Fragment,{children:a.map((a,i)=>(0,t.jsx)(q,{tpl:r.zig[i%r.zig.length],bag:{title:a.title,text:a.text,image:e,placeholders:l}},i))})}let n=o.why;if(n)return(0,t.jsx)(q,{tpl:n,bag:{title:e.title||void 0,lines:a.map(e=>e.title||e.text||"")}});return s(e.title)}case"text":{let i=o.statement??o.why;if(i&&e.body)return(0,t.jsx)(q,{tpl:i,bag:{title:e.title||void 0,text:e.body,edit:{title:"title",text:"body"}}});if(r.kits.facts&&e.body){let i=(a.trust??(0,y.trustRow)()).map(e=>({icon:I[e.key],label:e.title}));return(0,t.jsx)(q,{tpl:r.kits.facts,bag:{kit:{kind:"facts",title:e.title||void 0,text:e.body,rings:i}}})}return s(e.title)}case"timeline":case"mechanism":{let a="timeline"===e.type?e.points.filter(e=>e.when.trim()||e.what.trim()).map(e=>({title:e.when,text:e.what||void 0})):e.steps.filter(e=>e.title.trim()||e.text.trim()).map(e=>({title:e.title,text:e.text||void 0}));if(!a.length||"mechanism"===e.type&&e.ingredients.some(e=>e.name.trim()))return s(e.title);if(o.steps)return(0,t.jsx)(q,{tpl:o.steps,bag:{title:e.title||void 0,items:a,edit:{title:"title"}}});if(r.kits.road)return(0,t.jsx)(q,{tpl:r.kits.road,bag:{kit:{kind:"road",title:e.title||void 0,items:a}}});if(o.features)return(0,t.jsx)(q,{tpl:o.features,bag:{title:e.title||void 0,items:a,edit:{title:"title"}}});return s(e.title)}case"faq":case"objections":{let a="faq"===e.type?e.items.filter(e=>e.q.trim()).map(e=>({q:e.q,a:e.a})):e.items.filter(e=>e.doubt.trim()).map(e=>({q:e.doubt,a:e.answer})),i=o.faq;if(!i||!a.length)return s(e.title);let l="objections"===e.type&&e.guarantee.trim()?e.guarantee:null;return(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)(q,{tpl:i,bag:{title:e.title||void 0,faq:a,edit:{title:"title"}}}),l&&(0,t.jsx)(R,{plan:r,children:(0,t.jsx)("p",{className:"lp-guarantee",...O(l)})})]})}case"urgency":{let r=o.cta;if(!r)return(0,t.jsx)(t.Fragment,{children:i(e)});let l="offer"===e.countdown?!!a.offerEndsAt:e.minutes>0,s=e.showRealStock?(0,y.lowStock)(a.stock):null;if(!e.text&&!l&&null===s)return null;let n=l||null!==s?i({...e,text:""}):null;return(0,t.jsx)(q,{tpl:r,bag:{banner:{title:e.text||void 0,body:n,cta:"اطلب الآن"}}})}case"form":{let i=o.cta,l=i&&(e.title||e.subtitle)?(0,t.jsx)(q,{tpl:i,bag:{banner:{title:e.title||void 0,text:e.subtitle||void 0}}}):null;return(0,t.jsxs)(t.Fragment,{children:[l,(0,t.jsx)("section",{className:"zd-order-section",style:r.skin.orderBg?{background:r.skin.orderBg}:void 0,children:(0,t.jsxs)("div",{className:"container",children:[!l&&e.title&&(0,t.jsx)("h2",{className:"lp-h2","data-edit":"title",...O(e.title)}),!l&&e.subtitle&&(0,t.jsx)("p",{className:"lp-sub","data-edit":"subtitle",...O(e.subtitle)}),a.form]})})]})}case"footer":return(0,t.jsx)("footer",{className:"zd-footer",children:(0,t.jsx)("div",{className:"container",children:i(e)})});case"sticky":case"thankyou":return(0,t.jsx)(t.Fragment,{children:i(e)});default:return s("title"in e?e.title:void 0)}}function W(e){let t=e??"";return(0,v.isRich)(t)?{dangerouslySetInnerHTML:{__html:(0,v.sanitizeRich)(t)}}:{children:t}}function M({section:e,children:a}){let{outer:r,inner:i,overlay:o,vars:l}=(0,w.lookStyles)(e.look);if((0,w.isPlainLook)(e.look))return(0,t.jsx)(t.Fragment,{children:a});let s=e.look?.text;return(0,t.jsxs)("div",{style:{...r,...l},"data-look-color":i.color?"":void 0,"data-look-it":i.color||l["--look-heading"]?"":void 0,"data-look-wide":e.look?.width==="wide"||e.look?.width==="full"?"":void 0,"data-look-size":s?.scale&&"m"!==s.scale?"":void 0,"data-look-align":e.look?.align&&"center"!==e.look.align?"":void 0,"data-look-font":s?.font?"":void 0,"data-look-italic":s?.italic?"":void 0,"data-look-weight":s?.weight?"":void 0,"data-look-pad":void 0!==l["--look-section-pad"]?"":void 0,children:[o>0&&(0,t.jsx)("div",{"aria-hidden":!0,style:{position:"absolute",inset:0,background:`rgba(0,0,0,${o})`}}),(0,t.jsx)("div",{style:i,children:a})]})}function $({section:e,ctx:a,lead:o=!1}){switch(e.type){case"announcement":if(!e.text)return a.building?(0,t.jsx)(P,{label:"شريط إعلان — اكتب جملة قصيرة"}):null;return(0,t.jsx)("div",{className:"lp-announce","data-edit":"text",style:e.look?.text?.color?{color:"inherit"}:void 0,...W(e.text)});case"hero":return(0,t.jsx)(_,{section:e,ctx:a});case"slider":{let r=(e.slides??[]).filter(e=>e.image);if(r.length)return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(T.Slider,{images:r.map(e=>e.image),captions:r,autoplay:e.autoplay,seconds:e.seconds})});let i=e.images.filter(Boolean);if(!i.length){if(!a.building)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(P,{label:"صور متحركة — ارفع صورة أو أكثر"})})}return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(T.Slider,{images:i,autoplay:e.autoplay,seconds:e.seconds})})}case"thankyou":if(!a.building)return null;return(0,t.jsx)("section",{className:"lp-section",children:(0,t.jsxs)("div",{style:{border:"2px dashed var(--store-accent-border)",borderRadius:"var(--store-radius)",padding:"22px 16px",textAlign:"center",background:"var(--store-accent-tint)"},children:[(0,t.jsx)("p",{style:{fontSize:11,fontWeight:700,color:"var(--store-muted)"},children:"صفحة الشكر — تظهر مكان النموذج بعد إرسال الطلب"}),(0,t.jsx)("p",{style:{fontSize:16,fontWeight:800,color:"var(--store-text)",marginTop:8},children:e.title||"تم تسجيل طلبك بنجاح"}),(0,t.jsx)("p",{style:{fontSize:12.5,color:"var(--store-muted)",marginTop:4,whiteSpace:"pre-line"},children:e.message||"سنتواصل معك قريبًا لتأكيد الطلب."})]})});case"benefits":{let a=e.items.map((e,t)=>({item:e,at:t})).filter(({item:e})=>e.title||e.text);if(!a.length)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)("ul",{className:"lp-benefits",children:a.map(({item:e,at:a})=>(0,t.jsxs)("li",{children:[(0,t.jsx)("span",{className:"lp-benefit-mark","aria-hidden":!0,children:(0,t.jsx)(r.Check,{size:15,strokeWidth:3})}),(0,t.jsxs)("div",{children:[(0,t.jsx)("strong",{"data-it":"","data-edit":`items.${a}.title`,...W(e.title)}),e.text&&(0,t.jsx)("p",{"data-edit":`items.${a}.text`,...W(e.text)})]})]},a))})})}case"gallery":{let r=e.images.filter(Boolean);if(!r.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)("div",{className:"lp-gallery",children:[0,1,2].map(e=>(0,t.jsx)(D,{label:"صورة",ratio:1},e))})})}return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)("div",{className:"lp-gallery","data-layout":e.layout,children:r.map((e,a)=>(0,t.jsx)("img",{src:e,alt:"",loading:o&&0===a?"eager":"lazy",fetchPriority:o&&0===a?"high":void 0},a))})})}case"catalog":{var l;let r=a.catalog,i=r?.items??[],o="both"===e.source?i:i.filter(t=>t.kind===("pages"===e.source?"page":"product")),s=function(e,t){if("shelf"===t)return e;let a=e.map((e,t)=>({item:e,i:t})),r=e=>a.sort((t,a)=>{let r=e(t.item),i=e(a.item);return null===r&&null===i?t.i-a.i:null===r?1:null===i?-1:r-i||t.i-a.i}).map(e=>e.item);return r("newest"===t?e=>void 0===e.addedAt?null:-e.addedAt:"priceAsc"===t?e=>null!==e.price&&e.price>0?e.price:null:e=>void 0===e.sold?null:-e.sold)}(r?.activeCategory?o.filter(e=>e.categoryId===r.activeCategory):o,e.sort??"shelf"),n=e.limit>0?s.slice(0,e.limit):s,d=e.sort&&"shelf"!==e.sort&&!e.title.replace(/<[^>]*>/g,"").trim()?(l=e.sort,"newest"===l?n.every(e=>void 0!==e.addedAt)?"وصل حديثاً":"مختارات":"priceAsc"===l?"الأقل سعراً":"best"===l?n.length>0&&n.every(e=>void 0!==e.sold)?"الأكثر مبيعاً":"مختارات":""):e.title;if(0===n.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:d,children:(0,t.jsx)("div",{className:`lp-catalog lp-catalog-${e.cardSize}`,style:{"--store-cat-cols":e.columns},children:[0,1,2].map(e=>(0,t.jsxs)("span",{className:"lp-catalog-card",children:[(0,t.jsx)("span",{className:"lp-catalog-media",children:(0,t.jsx)("span",{className:"lp-catalog-noimg","data-letter":"؟","aria-hidden":!0})}),(0,t.jsxs)("span",{className:"lp-catalog-body",children:[(0,t.jsx)("span",{className:"lp-catalog-name",children:"اسم المنتج أو الصفحة"}),(0,t.jsxs)("span",{className:"lp-catalog-price",dir:"ltr",children:["0 ",a.currency]})]})]},e))})})}let c=e.showCategories&&(r?.categories.length??0)>0?r.categories:[];return(0,t.jsxs)(H,{title:d,children:[c.length>0&&(0,t.jsx)("div",{className:"lp-catalog-cats",children:[{id:"",name:"الكل"},...c].map(e=>{let a=(r.activeCategory??"")===e.id,i=r.categoryHref?r.categoryHref(e.id||null):null,o=`lp-catalog-cat${a?" is-on":""}`;return i?(0,t.jsx)("a",{href:i,className:o,"aria-current":a?"true":void 0,"data-ink":a?"":void 0,children:e.name},e.id):(0,t.jsx)("span",{className:o,"data-ink":a?"":void 0,children:e.name},e.id)})}),(0,t.jsx)("div",{className:`lp-catalog lp-catalog-${e.cardSize}`,style:{"--store-cat-cols":e.columns},children:n.map(r=>(0,t.jsxs)("a",{href:r.href,className:"lp-catalog-card",children:[(0,t.jsxs)("span",{className:"lp-catalog-media",children:["page"===r.kind&&(0,t.jsx)("span",{className:"lp-catalog-tag","data-ink":"",children:"عرض خاص"}),r.image?(0,t.jsx)("img",{src:r.image,alt:"",loading:"lazy"}):(0,t.jsx)("span",{className:"lp-catalog-noimg","data-letter":(r.name??"").trim().charAt(0)||"—","aria-hidden":!0})]}),(0,t.jsxs)("span",{className:"lp-catalog-body",children:[(0,t.jsx)("span",{className:"lp-catalog-name",children:r.name}),e.showPrice&&null!==r.price&&r.price>0&&(0,t.jsxs)("span",{className:"lp-catalog-price",dir:"ltr",children:[r.price.toLocaleString("en-US",{maximumFractionDigits:2})," ",a.currency]})]})]},`${r.kind}-${r.id}`))})]})}case"text":{let r=e.body.trim(),i=!!e.title.replace(/<[^>]*>/g,"").trim();if(!r&&!i&&!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:r?(0,t.jsx)("div",{className:"lp-prose","data-edit":"body","data-edit-plain":"",children:r.split(/\n{2,}/).map((e,a)=>(0,t.jsx)("p",{children:e},a))},r):a.placeholders&&(0,t.jsx)("div",{className:"lp-prose","data-edit":"body","data-edit-plain":"","data-edit-empty":"",children:(0,t.jsx)("p",{style:{opacity:.55},children:"اكتب النص هنا…"})},"empty")})}case"offers":if(!a.offers.length)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(k.OfferCards,{offers:a.offers,currency:a.currency})});case"reviews":{let r=a.reviews?.items??[],o=e.items.map((e,t)=>({r:e,at:t})).filter(({r:e})=>e.text.trim());if(r.length)return(0,t.jsxs)(H,{title:e.title,children:[a.reviews?.showAverage&&null!==a.reviews.average&&(0,t.jsxs)("p",{className:"lp-reviews-average",children:[(0,t.jsx)("strong",{children:a.reviews.average})," من 5 — ",a.reviews.count," تقييم من مشترين"]}),(0,t.jsxs)("div",{className:"lp-reviews",children:[r.map(e=>(0,t.jsxs)("figure",{children:[(0,t.jsx)("div",{className:"lp-stars","aria-label":`${e.rating} من 5`,children:Array.from({length:5},(a,r)=>(0,t.jsx)(i.Star,{size:13,fill:r<e.rating?"currentColor":"none",strokeWidth:1.5},r))}),(0,t.jsx)("blockquote",{children:e.text}),(0,t.jsxs)("figcaption",{children:[[e.firstName,e.city].filter(Boolean).join(" · "),(0,t.jsx)("span",{className:"lp-review-badge",children:"مشتري مؤكَّد"})]})]},e.id)),o.map(({r:e,at:a})=>(0,t.jsxs)("figure",{children:[(0,t.jsx)("div",{className:"lp-stars","aria-label":`${e.stars} من 5`,children:Array.from({length:5},(a,r)=>(0,t.jsx)(i.Star,{size:13,fill:r<e.stars?"currentColor":"none",strokeWidth:1.5},r))}),(0,t.jsx)("blockquote",{"data-edit":`items.${a}.text`,...W(e.text)}),e.name&&(0,t.jsx)("figcaption",{"data-edit":`items.${a}.name`,...W(e.name)})]},`m${a}`))]})]});if(!o.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(P,{label:"آراء العملاء — تضيف آراءً حقيقية من زبائنك"})})}return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)("div",{className:"lp-reviews",children:o.map(({r:e,at:a})=>(0,t.jsxs)("figure",{children:[(0,t.jsx)("div",{className:"lp-stars","aria-label":`${e.stars} من 5`,children:Array.from({length:5},(a,r)=>(0,t.jsx)(i.Star,{size:13,fill:r<e.stars?"currentColor":"none",strokeWidth:1.5},r))}),(0,t.jsx)("blockquote",{"data-edit":`items.${a}.text`,...W(e.text)}),e.name&&(0,t.jsx)("figcaption",{"data-edit":`items.${a}.name`,...W(e.name)})]},a))})})}case"faq":{let r=e.items.filter(e=>e.q.trim());if(!r.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(P,{label:"الأسئلة الشائعة — تكتب أسئلتك وأجوبتك"})})}return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(z.FaqList,{items:r})})}case"comparison":{let r=e.rows.filter(e=>e.aspect.trim());if(!r.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(P,{label:"جدول المقارنة — تكتب الفروق التي يقدر الزبون يتحقّق منها"})})}return(0,t.jsx)(H,{title:e.title,children:(0,t.jsxs)("table",{className:"lp-compare",children:[(0,t.jsx)("thead",{children:(0,t.jsxs)("tr",{children:[(0,t.jsx)("th",{}),(0,t.jsx)("th",{className:"lp-compare-ours",children:e.oursLabel}),(0,t.jsx)("th",{children:e.theirsLabel})]})}),(0,t.jsx)("tbody",{children:r.map((e,a)=>(0,t.jsxs)("tr",{children:[(0,t.jsx)("th",{scope:"row","data-it":"",children:e.aspect}),(0,t.jsx)("td",{className:"lp-compare-ours",children:e.ours}),(0,t.jsx)("td",{children:e.theirs})]},a))})]})})}case"timeline":{let r=e.points.filter(e=>e.when.trim()||e.what.trim());if(!r.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(P,{label:"خط زمني — متى، وماذا يحدث"})})}return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)("ol",{className:"lp-timeline",children:r.map((e,a)=>(0,t.jsxs)("li",{children:[(0,t.jsx)("span",{className:"lp-timeline-when","data-it":"",children:e.when}),(0,t.jsx)("span",{className:"lp-timeline-what",children:e.what})]},a))})})}case"quiz":{let r=e.questions.filter(e=>e.ask.trim());if(!r.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(P,{label:"ثلاثة أسئلة — كل واحد بخيارين أو ثلاثة"})})}return(0,t.jsxs)(H,{title:e.title,children:[(0,t.jsx)("ol",{className:"lp-quiz",children:r.map((e,a)=>(0,t.jsxs)("li",{children:[(0,t.jsx)("p",{className:"lp-quiz-ask","data-it":"",children:e.ask}),(0,t.jsx)("div",{className:"lp-quiz-options",children:e.options.filter(Boolean).map((e,a)=>(0,t.jsx)("span",{className:"lp-quiz-option",children:e},a))})]},a))}),e.result.trim()&&(0,t.jsx)("p",{className:"lp-quiz-result",...W(e.result)})]})}case"objections":{let r=e.items.filter(e=>e.doubt.trim());if(!r.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(P,{label:"الاعتراضات — ما يمنع الطلب، وجوابه"})})}return(0,t.jsxs)(H,{title:e.title,children:[(0,t.jsx)("div",{className:"lp-objections",children:r.map((e,a)=>(0,t.jsxs)("div",{className:"lp-objection",children:[(0,t.jsx)("p",{className:"lp-objection-doubt","data-it":"",children:e.doubt}),(0,t.jsx)("p",{className:"lp-objection-answer",children:e.answer})]},a))}),e.guarantee.trim()&&(0,t.jsx)("p",{className:"lp-guarantee",...W(e.guarantee)})]})}case"mechanism":{let r=e.steps.filter(e=>e.title.trim()||e.text.trim()),i=e.ingredients.filter(e=>e.name.trim());if(!r.length&&!i.length){if(!a.placeholders)return null;return(0,t.jsx)(H,{title:e.title,children:(0,t.jsx)(P,{label:"الخطوات والمكوّنات — وما يفعله كل واحد"})})}return(0,t.jsxs)(H,{title:e.title,children:[r.length>0&&(0,t.jsx)("ol",{className:"lp-mechanism",children:r.map((e,a)=>(0,t.jsxs)("li",{children:[(0,t.jsx)("span",{className:"lp-mechanism-step","data-it":"",children:e.title}),(0,t.jsx)("span",{className:"lp-mechanism-text",children:e.text})]},a))}),i.length>0&&(0,t.jsx)("dl",{className:"lp-ingredients",children:i.map((e,a)=>(0,t.jsxs)("div",{children:[(0,t.jsx)("dt",{"data-it":"",children:e.name}),(0,t.jsx)("dd",{children:e.does})]},a))})]})}case"urgency":return(0,t.jsx)(K,{section:e,ctx:a});case"form":return(0,t.jsxs)("section",{className:"lp-section lp-form-section",children:[e.title&&(0,t.jsx)("h2",{className:"lp-h2","data-edit":"title",...W(e.title)}),e.subtitle&&(0,t.jsx)("p",{className:"lp-sub","data-edit":"subtitle",...W(e.subtitle)}),a.form]});case"trust":return(0,t.jsx)(B,{section:e,ctx:a});case"footer":{let r=e.columns.map((e,t)=>({col:e,at:t,links:e.links.map((e,t)=>({link:e,li:t})).filter(({link:e})=>e.label&&e.url)})).filter(({col:e,links:t})=>e.title||t.length),i=a.store?.logo||e.logo,o=a.store?.phone||e.phone;return(0,t.jsxs)("footer",{className:"lp-footer",children:[i&&(0,t.jsx)("img",{src:i,alt:a.store?.name??"",className:"lp-footer-logo"}),r.length>0&&(0,t.jsx)("nav",{className:"lp-footer-cols",children:r.map(({col:e,at:a,links:r})=>(0,t.jsxs)("div",{children:[e.title&&(0,t.jsx)("h3",{"data-edit":`columns.${a}.title`,...W(e.title)}),(0,t.jsx)("ul",{children:r.map(({link:e,li:r})=>(0,t.jsx)("li",{children:(0,t.jsx)("a",{href:e.url,target:"_blank",rel:"noopener noreferrer nofollow","data-edit":`columns.${a}.links.${r}.label`,children:e.label})},r))})]},a))}),o&&(0,t.jsxs)("a",{className:"lp-footer-phone",href:`tel:${o.replace(/[^\d+]/g,"")}`,dir:"ltr",children:[(0,t.jsx)(n.Phone,{size:14}),(0,t.jsx)("span",{children:o})]}),(0,t.jsx)("p",{"data-edit":"text",...W(e.text||"جميع الحقوق محفوظة")})]})}case"sticky":return(0,t.jsxs)(t.Fragment,{children:[a.building&&(0,t.jsx)(P,{label:"الزر العائم — بيطفو أسفل الشاشة للزائر"}),(0,t.jsx)(S.StickyCta,{text:e.text,showPrice:e.showPrice,offers:a.offers,basePrice:a.price,currency:a.currency,whatsapp:a.whatsapp??null,motion:e.motion,motionSpeed:e.motionSpeed})]})}}function H({title:e,children:a}){return(0,t.jsxs)("section",{className:"lp-section",children:[e&&(0,t.jsx)("h2",{className:"lp-h2","data-edit":"title",...W(e)}),a]})}function P({label:e}){return(0,t.jsx)("div",{style:{padding:"18px 14px",textAlign:"center",border:"2px dashed var(--store-accent-border)",borderRadius:"var(--store-radius)",background:"var(--store-accent-tint)",color:"var(--store-accent)",fontSize:12,fontWeight:700},children:e})}function D({label:e,ratio:a}){return(0,t.jsx)("div",{style:{aspectRatio:`1 / ${a}`,width:"100%",display:"flex",alignItems:"center",justifyContent:"center",gap:6,border:"2px dashed var(--store-accent-border)",borderRadius:"var(--store-radius)",background:"var(--store-accent-tint)",color:"var(--store-accent)",fontSize:12,fontWeight:700},children:e})}function _({section:e,ctx:a}){let r=e.headline||a.productName,i=a.offers.find(e=>e.isDefault)??a.offers[0]??null,o=i?i.price:a.price,l=i?i.listPrice??i.compareAtPrice??null:null;return(0,t.jsxs)("header",{className:"lp-hero","data-hero":e.variant,children:[e.image?(0,t.jsx)("img",{src:e.image,alt:r,className:"lp-hero-img"}):a.placeholders&&(0,t.jsx)(D,{label:"صورة المنتج",ratio:.62}),(0,t.jsx)("h1",{className:"lp-h1","data-edit":"headline",...W(r)}),e.subheadline&&(0,t.jsx)("p",{className:"lp-hero-sub","data-edit":"subheadline",...W(e.subheadline)}),e.showPrice&&o>0&&(0,t.jsxs)("p",{className:"lp-price",dir:"ltr",children:[null!==l&&l>o&&(0,t.jsx)("s",{children:(0,E.moneyText)(l,a.currency,a.minorUnit??2)}),(0,E.moneyText)(o,a.currency,a.minorUnit??2)]}),i&&a.offers.length>0&&(0,t.jsxs)(N.OrderCta,{className:"lp-hero-offers","data-ink":"",children:[(0,t.jsx)("b",{children:i.name}),i.freeQuantity>0&&(0,t.jsxs)("em",{children:["+",i.freeQuantity," مجاناً"]}),a.offers.length>1&&(0,t.jsxs)("span",{children:[(0,y.offersCountAr)(a.offers.length)," — اختر عرضك"]})]}),(0,t.jsx)(N.OrderCta,{className:"lp-cta","data-edit":"ctaText",children:e.ctaText||"اطلب الآن"}),(0,t.jsx)("p",{className:"lp-hero-cod",children:b.COD_LINE})]})}function B({section:e,ctx:a}){let r=e.items.map((e,t)=>({item:e,at:t})).filter(({item:e})=>e.title),i=[s.Wallet,l.Truck,o.ShieldCheck];if(r.length)return(0,t.jsx)("div",{className:"lp-trust",children:r.map(({item:e,at:a})=>{let r=i[a%i.length];return(0,t.jsxs)("div",{children:[(0,t.jsx)(r,{size:18,style:{color:"var(--store-accent)"}}),(0,t.jsx)("strong",{"data-it":"","data-edit":`items.${a}.title`,...W(e.title)}),e.text&&(0,t.jsx)("span",{"data-edit":`items.${a}.text`,...W(e.text)})]},a)})});let n=a.trust??(0,y.trustRow)();return(0,t.jsx)("div",{className:"lp-trust","data-facts":"",children:n.map((e,a)=>{let r="cod"===e.key?s.Wallet:"delivery"===e.key?l.Truck:o.ShieldCheck,i=(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)(r,{size:18,style:{color:"var(--store-accent)"}}),(0,t.jsx)("strong",{"data-it":"",children:e.title}),(0,t.jsx)("span",{children:e.text})]});return e.href?(0,t.jsx)("a",{href:e.href,children:i},a):(0,t.jsx)("div",{children:i},a)})})}function K({section:e,ctx:a}){let r=e.showRealStock?(0,y.lowStock)(a.stock):null,i="offer"===e.countdown,o=i?a.offerEndsAt??null:null,l=i?!!o:e.minutes>0;return e.text||l||null!==r?(0,t.jsxs)("div",{className:"lp-urgency",children:[e.text&&(0,t.jsx)("p",{children:e.text}),l&&(0,t.jsx)(j.Countdown,{minutes:e.minutes,id:e.id,persist:!a.building,until:o}),null!==r&&(0,t.jsxs)("p",{className:"lp-stock",children:["بقي ",(0,t.jsx)("strong",{children:r})," فقط في المخزون"]})]}):null}function U({section:e,selection:a,first:i,last:o,children:l}){let s=a.activeId===e.id,n=!e.enabled,y=a.copiedFromId===e.id;return(0,t.jsxs)("div",{role:"button",tabIndex:0,"data-block-id":e.id,onClick:t=>{t.stopPropagation(),a.onSelect(e.id)},onKeyDown:t=>{t.target===t.currentTarget&&("Enter"===t.key||" "===t.key)&&(t.preventDefault(),a.onSelect(e.id))},className:`group relative cursor-pointer outline-none transition-[box-shadow] ${s?"z-10 shadow-[inset_0_0_0_2px_#b8256e]":"hover:shadow-[inset_0_0_0_2px_#f2c9dd]"}`,children:[(0,t.jsxs)("span",{className:`pointer-events-none absolute start-2 top-2 z-20 rounded-md px-2 py-0.5 text-[10px] font-semibold text-white transition-opacity ${s?"bg-[#b8256e] opacity-100":"bg-[#121926]/70 opacity-0 group-hover:opacity-100"}`,children:[a.label(e),n&&" — مخفي"]}),(0,t.jsx)("div",{style:n?{opacity:.45}:void 0,children:l}),s&&(0,t.jsxs)("div",{"data-block-bar":!0,className:"z-30 mt-1 mb-2 flex flex-wrap items-center gap-1 rounded-lg bg-white p-1 shadow-lg ring-1 ring-[#e3e8ef]",style:{position:"sticky",bottom:8,marginInline:8,zoom:1/(a.zoom||1)},onClick:e=>e.stopPropagation(),children:[(0,t.jsx)(G,{title:"تعديل",onClick:()=>a.onEdit?.(e.id),icon:(0,t.jsx)(u.Pencil,{className:"h-3.5 w-3.5"})}),a.canDuplicate?.(e)!==!1&&(0,t.jsx)(G,{title:"تكرار",onClick:()=>a.onDuplicate?.(e.id),icon:(0,t.jsx)(f.CopyPlus,{className:"h-3.5 w-3.5"})}),(0,t.jsx)(G,{title:y?"نُسخ — الصقه على قسم ثاني":"نسخ الشكل",onClick:()=>a.onCopyLook?.(e.id),icon:y?(0,t.jsx)(r.Check,{className:"h-3.5 w-3.5"}):(0,t.jsx)(x.ClipboardCopy,{className:"h-3.5 w-3.5"})}),a.hasCopiedLook&&!y&&(0,t.jsx)(G,{title:"لصق الشكل",onClick:()=>a.onPasteLook?.(e.id),icon:(0,t.jsx)(g.ClipboardPaste,{className:"h-3.5 w-3.5"})}),(0,t.jsx)("span",{className:"mx-0.5 h-4 w-px bg-[#e3e8ef]"}),(0,t.jsx)(G,{title:"لأعلى",disabled:i,onClick:()=>a.onMove?.(e.id,-1),icon:(0,t.jsx)(d.ChevronUp,{className:"h-3.5 w-3.5"})}),(0,t.jsx)(G,{title:"لأسفل",disabled:o,onClick:()=>a.onMove?.(e.id,1),icon:(0,t.jsx)(c.ChevronDown,{className:"h-3.5 w-3.5"})}),!b.LOCKED_SECTIONS.includes(e.type)&&(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)(G,{title:e.enabled?"إخفاء":"إظهار",onClick:()=>a.onToggle?.(e.id),icon:e.enabled?(0,t.jsx)(h.EyeOff,{className:"h-3.5 w-3.5"}):(0,t.jsx)(p.Eye,{className:"h-3.5 w-3.5"})}),(0,t.jsx)(G,{title:"حذف",danger:!0,onClick:()=>a.onRemove?.(e.id),icon:(0,t.jsx)(m.Trash2,{className:"h-3.5 w-3.5"})})]}),a.toolbar&&(0,t.jsxs)(t.Fragment,{children:[(0,t.jsx)("span",{className:"mx-0.5 h-4 w-px bg-[#e3e8ef]"}),a.toolbar(e)]})]})]})}function G({title:e,icon:a,onClick:r,disabled:i,danger:o}){return(0,t.jsx)("button",{type:"button",title:e,"aria-label":e,disabled:i,onClick:r,className:`cursor-pointer rounded p-1 disabled:cursor-default disabled:opacity-30 ${o?"text-[#fb323f] hover:bg-[#feecee]":"text-[#364152] hover:bg-[#eef2f6]"}`,children:a})}e.s(["PageBlocks",0,function({sections:e,ctx:r,selection:i}){let o=i?e:e.filter(e=>e.enabled),l=o.slice(0,3).find(e=>"gallery"===e.type)?.id,s=r.design?function(e,t=[],a=(0,y.trustRow)()){let r={};for(let t of e.sections)r[t.role]||(r[t.role]=t);let i=e.sections.filter(e=>"zig"===e.role),o={};for(let t of e.sections){if("kit"!==t.role)continue;let e=function(e){for(let t of e.rows)for(let e of t.cols)for(let t of e.widgets){if("html"!==t.k)continue;let e=t.parts.find(e=>"kit"===e.m);if(e&&"kit"===e.m)return e}return null}(t)?.kind;e&&!o[e]&&(o[e]=t)}let l=r.features??r.why??r.steps??r.faq??r.statement??null,s=t.find(e=>"hero"===e.type),n=s&&"hero"===s.type&&s.image?s.image:void 0,d=t.filter(e=>"benefits"===e.type&&e.enabled).flatMap(e=>"benefits"===e.type?e.items.map(e=>{var t;return t=e.title,(0,v.isRich)(t)?(0,v.sanitizeRich)(t).replace(/<[^>]*>/g,"").trim():t.trim()}):[]).filter(Boolean);return{skin:e,first:r,zig:i,frame:l,heroImage:n,kits:o,marquee:d.length?d:a.map(e=>e.title).filter(Boolean)}}(r.design,o,r.trust??(0,y.trustRow)()):null;return(0,t.jsx)(t.Fragment,{children:o.map((e,n)=>{let d=s?(0,t.jsx)(F,{section:e,ctx:r,plan:s,plain:e=>$({section:e,ctx:r,lead:e.id===l})}):(0,t.jsx)(M,{section:e,children:(0,t.jsx)($,{section:e,ctx:r,lead:e.id===l})});return i?(0,t.jsx)(U,{section:e,selection:i,first:0===n,last:n===o.length-1,children:d},e.id):(0,t.jsx)(a.default.Fragment,{children:d},e.id)})})}],202088),e.s(["FormPlaceholder",0,function(){return(0,t.jsxs)("div",{style:{border:"2px dashed var(--store-accent-border)",borderRadius:"var(--store-radius)",padding:"28px 16px",textAlign:"center",background:"var(--store-accent-tint)"},children:[(0,t.jsx)("p",{style:{fontSize:13,fontWeight:800,color:"var(--store-accent)"},children:"نموذج الطلب"}),(0,t.jsx)("p",{style:{fontSize:11.5,color:"var(--store-muted)",marginTop:4},children:"حقول «الدفع» تبع المتجر وبترتيبه — بتطلع كاملة بالصفحة المنشورة"})]})}],551936);var V=e.i(416190);let Y=`
/* ─────────────────────────────────────────────────────
   THE FACES WE SERVE OURSELVES.

   Everything else in the library comes from Google, which is one link and
   no files. These are here because the family is not on Google AND its
   licence permits us to serve it — a combination that is rarer than it
   sounds. Most Arabic display fonts, free to download or not, forbid
   exactly this: putting the file on a server where a visitor's browser can
   fetch it. The notice each licence requires sits beside the files.

   'swap' so the words are readable while the face arrives; a page that
   shows nothing for 400ms looks broken on a slow phone.
   ───────────────────────────────────────────────────── */
@font-face {
  font-family: 'Kawkab Mono';
  src: url('/fonts/kawkab-300.woff2') format('woff2');
  font-weight: 300;
  font-style: normal;
  font-display: swap;
}
@font-face {
  font-family: 'Kawkab Mono';
  src: url('/fonts/kawkab-700.woff2') format('woff2');
  font-weight: 700;
  font-style: normal;
  font-display: swap;
}

.lp-root {
  font-family: var(--store-font);
  color: var(--store-text);
  background-color: var(--store-page);
  /* The page's own photograph, veiled, behind every block. 'cover' and a
     centred position so a portrait photo on a wide screen still fills it;
     'fixed' so the picture stays put while the page scrolls over it, which
     is the whole reason to put one there. */
  background-image: var(--store-page-image, none);
  background-size: cover;
  background-position: center;
  background-attachment: fixed;
  line-height: 1.7;
  -webkit-font-smoothing: antialiased;
}
/* iOS never honours a fixed attachment properly — it sizes the picture to
   the viewport and leaves it juddering behind the scroll. A touch screen
   gets the plain, predictable version instead. */
@media (hover: none) { .lp-root { background-attachment: scroll; } }
.lp-root *, .lp-root *::before, .lp-root *::after { box-sizing: border-box; }
.lp-root p { margin: 0; }

/* ── announcement ── */
.lp-announce {
  background: var(--store-accent);
  color: var(--store-accent-text);
  text-align: center;
  font-size: 13px;
  font-weight: 700;
  padding: 10px 16px;
  letter-spacing: .2px;
}

/* ── hero ── */
.lp-hero {
  max-width: 860px;
  margin: 0 auto;
  padding: 32px 20px 36px;
  text-align: center;
}

/* ── WHAT THE FIRST SCREEN LEADS WITH ──
   Four arrangements, and not one of them is \xabthe shop's name, alone\xbb —
   that is enforced by the vocabulary itself (layout-slots.ts), not by a
   rule somewhere else. Each keeps the price and the button: a first
   screen that shows neither has asked a wary customer to scroll before
   telling them anything they came for. */
.lp-hero[data-hero='productFirst'] .lp-hero-img { order: -1; }

/* Split: the picture beside the words where there is room, stacked
   where there is not.

   \xabsplitProof\xbb IS THIS SHAPE, and that is why it is a selector here and
   not a renderer of its own. The names in this slot are the engine's one
   parts catalogue (layout-slots.ts), shared by the STORE's first screen
   and a landing page's hero block — see AUDIT-2a-delta.md \xa72 on the two
   vocabularies that share these words. \xabعيادة\xbb adds a first screen that
   puts the shop's terms beside something priced; on a landing page, which
   has one product and no shelf to prove anything with, the honest reading
   of that name is the split. A name with nothing behind it would render
   the default and tell nobody, which is the failure both lists exist to
   prevent. */
@media (min-width: 900px) {
  .lp-hero[data-hero='offerStrip'],
  .lp-hero[data-hero='splitProof'],
  .lp-hero[data-hero='categoryTiles'] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 26px;
    align-items: center;
    text-align: start;
  }
  .lp-hero[data-hero='offerStrip'] .lp-hero-img,
  .lp-hero[data-hero='splitProof'] .lp-hero-img,
  .lp-hero[data-hero='categoryTiles'] .lp-hero-img {
    grid-row: 1 / span 4;
    grid-column: 2;
    margin: 0;
  }
}

/* Editorial: one photograph, and the words over it rather than under. */
/* Turned by hand, never on its own: \xabسلايدر يدوي بثلاث شرائح كحد أقصى\xbb.
   Scroll-snap does it with no script at all, which is the cheapest
   possible carousel on a phone — and the only kind that cannot start
   moving while somebody is reading. */
.lp-hero[data-hero='slider'] {
  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  gap: 12px;
  scrollbar-width: none;
}
.lp-hero[data-hero='slider']::-webkit-scrollbar { display: none; }
.lp-hero[data-hero='slider'] > * { scroll-snap-align: center; flex: 0 0 100%; }

/* \xabworldFirst\xbb is the editorial shape on a landing page, for the same
   reason as \xabsplitProof\xbb above: one photograph filling the screen with
   the words over it is exactly what \xabعلامة\xbb does on a store's first
   screen — a product in its own world — and a landing page already has
   the one product that world belongs to. */
.lp-hero[data-hero='editorial'],
.lp-hero[data-hero='worldFirst'] { position: relative; }
.lp-hero[data-hero='editorial'] .lp-hero-img,
.lp-hero[data-hero='worldFirst'] .lp-hero-img { width: 100%; }
@media (min-width: 700px) {
  .lp-hero[data-hero='editorial'] .lp-h1,
  .lp-hero[data-hero='editorial'] .lp-hero-sub {
    position: relative;
    z-index: 1;
    /* Paper behind the words: text straight on a photograph is text
       nobody can read on half the photographs a seller uploads. */
    background: color-mix(in oklab, var(--store-card) 86%, transparent);
    padding: 10px 16px;
    border-radius: var(--store-radius);
  }
}
/* THE COD LINE, UNDER THE BUTTON AND ON THE FIRST SCREEN.
   Quiet — it reassures, it does not sell — but never hidden: no skin
   variable can remove it, because none of them is used here. */
.lp-hero-cod {
  margin: 10px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: var(--store-muted);
}
/* THE HERO IMAGE RESERVES ITS SPACE BEFORE IT ARRIVES.
   "height: auto" alone means the image occupies nothing until it loads and
   then pushes the headline, the price and the button down — a layout shift
   on the LCP element, which is the one place it costs most. The ratio is the
   same 0.62 the placeholder frame draws, so a page with a photograph and a
   page without lay out identically. */
.lp-hero-img {
  display: block;
  width: 100%;
  aspect-ratio: 1 / 0.62;
  object-fit: cover;
  max-width: 520px;
  margin: 0 auto 24px;
  height: auto;
  border-radius: var(--store-radius);
  border: 1px solid var(--store-border);
  background: var(--store-card);
}
.lp-h1 {
  font-size: clamp(24px, 5.2vw, 38px);
  font-weight: var(--store-heading-weight);
  line-height: 1.3;
  margin: 0 0 12px;
  letter-spacing: -.3px;
}
.lp-hero-sub {
  font-size: 15px;
  color: var(--store-muted);
  max-width: 560px;
  margin: 0 auto;
}
.lp-price {
  font-size: 30px;
  font-weight: 900;
  color: var(--store-accent);
  margin: 20px 0 0;
}
.lp-price span { font-size: 15px; font-weight: 700; }
/* The figure this bundle replaced, beside the one being charged. Smaller and
   quiet: a struck price the same size as the real one is two prices. */
.lp-price s {
  font-size: 17px;
  font-weight: 700;
  color: var(--store-muted);
  text-decoration-thickness: 1.5px;
  margin-inline-end: 10px;
}
/* THE OFFER, NAMED IN THE FIRST SCREEN, AS A WAY INTO THE PICKER.
   A line, not a card: a card here would read as a fourth place to choose a
   bundle beside the offers block and the form's own list. */
.lp-hero-offers {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
  padding: 8px 14px;
  border: 1px solid var(--store-accent-border);
  border-radius: var(--store-radius);
  background: var(--store-accent-tint);
  color: var(--store-text);
  text-decoration: none;
  font-size: 13.5px;
  /* 44px of tappable height on a phone, at 13.5px type. */
  min-height: 44px;
}
.lp-hero-offers b { font-weight: 800; color: var(--store-accent); }
.lp-hero-offers em { font-style: normal; font-weight: 700; color: var(--store-accent); }
/* A rule between the bundle's name and the count, because \xabقطعة واحدة 5
   عروض\xbb with only a gap between them reads as one sentence that does not
   parse. The rule is a separator, not an ornament: it sits between two
   pieces of text and behind neither. */
.lp-hero-offers span {
  color: var(--store-muted);
  border-inline-start: 1px solid var(--store-accent-border);
  padding-inline-start: 9px;
}

/* ── the one button shape on the page ── */
.lp-cta {
  display: inline-block;
  margin-top: 22px;
  background: var(--store-accent);
  color: var(--store-accent-text);
  font-size: 16px;
  font-weight: 800;
  text-decoration: none;
  padding: 14px 44px;
  border-radius: var(--store-radius);
  box-shadow: 0 6px 20px -8px var(--store-accent);
  transition: background .15s ease, transform .15s ease;
}
.lp-cta:hover { background: var(--store-accent-dark); transform: translateY(-1px); }
.lp-cta:active { transform: translateY(0); }

/* ── section rhythm: every block breathes the same ── */
.lp-section {
  max-width: 760px;
  margin: 0 auto;
  padding: 30px 20px;
}
.lp-h2 {
  font-size: clamp(19px, 3.6vw, 24px);
  font-weight: var(--store-heading-weight);
  margin: 0 0 18px;
  text-align: center;
}
.lp-sub {
  text-align: center;
  color: var(--store-muted);
  font-size: 13px;
  margin: -10px 0 18px;
}

/* ── benefits ── */
.lp-benefits { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.lp-benefits li {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  background: var(--store-card);
  border: 1px solid var(--store-border);
  border-radius: var(--store-radius);
  padding: 14px 16px;
}
.lp-benefit-mark {
  flex: 0 0 26px;
  height: 26px;
  border-radius: 999px;
  background: var(--store-accent-tint);
  color: var(--store-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 1px;
}
.lp-benefits strong { display: block; font-size: .906em; font-weight: 800; }
.lp-benefits strong + p { font-size: .8125em; color: var(--store-muted); margin-top: 2px; }

/* ── gallery ── */
.lp-gallery { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.lp-gallery img {
  width: 100%;
  height: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  border-radius: var(--store-radius);
  border: 1px solid var(--store-border);
}

/* A tall poster is the page itself: one under another, whole, never cropped. */
.lp-gallery[data-layout='stack'] { grid-template-columns: minmax(0, 1fr); gap: 0; max-width: 480px; margin-inline: auto; }
.lp-gallery[data-layout='stack'] img { height: auto; aspect-ratio: auto; object-fit: contain; border: 0; border-radius: 0; }

/* The order form, as a plain column (the form block's \xabمضغوط\xbb): name and phone side by side, the rest full width. */
.lp-form-compact { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.lp-form-compact > * { grid-column: 1 / -1; }
.lp-form-compact > .lp-half { grid-column: auto; }
.lp-radios { border: 0; padding: 0; margin: 0; }
.lp-radios-title { width: 100%; text-align: center; font-size: 13px; font-weight: 700; margin-bottom: 6px; }
.lp-radio { display: flex; align-items: center; gap: 10px; padding: 7px 4px; font-size: 13px; cursor: pointer; }
.lp-radio input { width: 18px; height: 18px; accent-color: var(--store-accent, #b8256e); }

/* The thank-you screen's offers — the form block's \xabبعد الطلب\xbb looks. One markup, the shape is the rule. */
.lp-after-banner { margin-top: 20px; border-radius: 12px; padding: 10px; text-align: center; font-size: 13px; font-weight: 700; background: var(--store-accent-tint); color: var(--store-accent); }
.lp-upsell[data-look=banner] { background: var(--store-accent); }
.lp-upsell[data-look=banner] * { color: var(--store-accent-text) !important; }
.lp-upsell[data-look=banner] .lp-upsell-yes { background: #fff !important; color: var(--store-accent) !important; }
.lp-upsell[data-look=compact] { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; text-align: start; }
.lp-upsell[data-look=compact] .lp-upsell-note { display: none; }
.lp-xsell-items[data-look=cards] { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.lp-xsell-items[data-look=cards] > * { flex-direction: column; text-align: center; margin: 0; }
.lp-xsell-items[data-look=cards] .lp-xsell-thumb { width: 100%; height: auto; aspect-ratio: 1; }

/* ── catalog: the shop's own pages and products ──
   ONE COLUMN COUNT IS THE SELLER'S, ONE IS THE PHONE'S. The
   --store-cat-cols variable is their choice for a wide screen; a phone is too
   narrow for three cards, and honouring the number there would make every
   shop unreadable on the device most shoppers hold. The media query at the
   bottom of this sheet widens it.
   (No backticks in this file: the whole stylesheet is one template
   literal, and one would end it.) */
.lp-catalog { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }

.lp-catalog-card {
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: calc(var(--store-radius) + 6px);
  background: var(--store-card, #fff);
  text-decoration: none;
  color: inherit;
  isolation: isolate;
  /* TWO SHADOWS, NOT A BORDER. A hairline round every card draws a grid of
     boxes; a card should read as an object sitting on the page. The first
     shadow is the contact edge, the second the soft ambient one. */
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--store-text) 6%, transparent),
    0 1px 2px color-mix(in srgb, var(--store-text) 8%, transparent),
    0 8px 24px -12px color-mix(in srgb, var(--store-text) 22%, transparent);
  transition: transform .28s cubic-bezier(.2, .7, .3, 1), box-shadow .28s cubic-bezier(.2, .7, .3, 1);
}
.lp-catalog-card:hover {
  transform: translateY(-4px);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--store-accent) 24%, transparent),
    0 2px 4px color-mix(in srgb, var(--store-text) 10%, transparent),
    0 20px 40px -16px color-mix(in srgb, var(--store-accent) 42%, transparent);
}

/* The picture is the product. It fills its frame and leans in a little
   when the cursor is on it — the one piece of motion a shop needs. */
.lp-catalog-media { position: relative; overflow: hidden; background: var(--store-page); }
.lp-catalog-card img {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  display: block;
  transition: transform .5s cubic-bezier(.2, .7, .3, 1);
}
.lp-catalog-card:hover img { transform: scale(1.055); }

/* NO PICTURE IS NOT A GREY RECTANGLE. Most of this shop's products have no
   photograph yet, and twenty flat grey blocks was the whole page. A soft
   wash of the shop's own colour with its initial in it reads as a place
   the picture goes, not as something broken. */
.lp-catalog-noimg {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1 / 1;
  background:
    radial-gradient(120% 90% at 22% 12%, color-mix(in srgb, var(--store-accent) 16%, transparent) 0%, transparent 62%),
    linear-gradient(140deg, color-mix(in srgb, var(--store-accent) 9%, var(--store-card)) 0%, var(--store-card) 70%);
}
.lp-catalog-noimg::after {
  content: attr(data-letter);
  font-size: clamp(26px, 7vw, 40px);
  font-weight: 900;
  line-height: 1;
  color: color-mix(in srgb, var(--store-accent) 30%, transparent);
}

/* Which of the two kinds this is. A landing page the seller built is a
   different thing from a catalogue product, and a shopper who cannot tell
   them apart cannot tell why one has an offer on it. */
.lp-catalog-tag {
  position: absolute;
  inset-inline-start: 10px;
  top: 10px;
  z-index: 2;
  padding: 3px 9px;
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: .2px;
  color: var(--store-accent-text, #fff);
  background: var(--store-accent);
  box-shadow: 0 2px 8px -2px color-mix(in srgb, var(--store-accent) 65%, transparent);
}

.lp-catalog-body {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 13px 14px 15px;
  /* The name block grows so every price in a row sits on one line,
     whatever the names above them did. */
  flex: 1;
}
.lp-catalog-name {
  font-weight: 800;
  font-size: .92rem;
  line-height: 1.5;
  letter-spacing: -.1px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex: 1;
}
/* THE PRICE IS A CHIP, NOT A LINE OF TEXT. It is the one number a shopper
   scans a grid for, and coloured text at the same weight as the name made
   them the same object. */
.lp-catalog-price {
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: .82rem;
  font-weight: 900;
  color: var(--store-accent);
  background: color-mix(in srgb, var(--store-accent) 11%, transparent);
}

/* The three sizes are the PICTURE's shape, not the grid's: the seller asks
   for bigger images, not fewer of them. */
.lp-catalog-sm .lp-catalog-card img,
.lp-catalog-sm .lp-catalog-noimg { aspect-ratio: 4 / 3; }
.lp-catalog-sm .lp-catalog-name { font-size: .82rem; }
.lp-catalog-sm .lp-catalog-body { padding: 10px 12px 12px; }
.lp-catalog-lg .lp-catalog-card img,
.lp-catalog-lg .lp-catalog-noimg { aspect-ratio: 3 / 4; }
.lp-catalog-lg .lp-catalog-name { font-size: 1.02rem; }
.lp-catalog-lg .lp-catalog-body { padding: 16px 17px 18px; }

/* ── the category row ── */
.lp-catalog-cats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 20px;
  justify-content: center;
}
.lp-catalog-cat {
  padding: 8px 16px;
  border-radius: 999px;
  border: 1px solid var(--store-border);
  background: var(--store-card);
  font-size: .82rem;
  font-weight: 700;
  text-decoration: none;
  color: var(--store-muted);
  /* A thumb needs somewhere to land; these are the one control on this
     block a shopper actually presses. */
  min-height: 40px;
  display: inline-flex;
  align-items: center;
  transition: color .2s ease, border-color .2s ease, background .2s ease, box-shadow .2s ease;
}
.lp-catalog-cat:hover { color: var(--store-text); border-color: var(--store-accent-border, var(--store-accent)); }
.lp-catalog-cat.is-on {
  background: var(--store-accent);
  border-color: var(--store-accent);
  color: var(--store-accent-text, #fff);
  box-shadow: 0 6px 16px -8px color-mix(in srgb, var(--store-accent) 80%, transparent);
}

/* ── slider ── */
.lp-slider { position: relative; overflow: hidden; border-radius: var(--store-radius); border: 1px solid var(--store-border); touch-action: pan-y; user-select: none; }
.lp-slider-track { display: flex; transition: transform 0.45s ease; }
.lp-slider-slide { flex: 0 0 100%; }
.lp-slider-slide img { display: block; width: 100%; aspect-ratio: 1 / 1; object-fit: cover; }
.lp-slider-dots { position: absolute; inset-inline: 0; bottom: 10px; display: flex; justify-content: center; gap: 6px; }
.lp-slider-dots button { width: 8px; height: 8px; border-radius: 999px; border: 0; padding: 0; background: rgba(255,255,255,0.6); box-shadow: 0 0 0 1px rgba(0,0,0,0.15); cursor: pointer; transition: width 0.2s; }
.lp-slider-dots button.on { width: 22px; background: var(--store-accent); }
@media (prefers-reduced-motion: reduce) { .lp-slider-track { transition: none; } }

/* ── free text ── */
.lp-prose p { font-size: 15px; color: var(--store-text); margin-bottom: 12px; white-space: pre-wrap; }
.lp-prose p:last-child { margin-bottom: 0; }

/* ── offers ──
   A compact row, not a poster. Three tiers used to fill the whole screen,
   which made choosing between them a scrolling exercise; side by side and
   one line each, the comparison is the point again. */
.lp-offers { display: grid; gap: 8px; }
.lp-offer {
  display: grid;
  grid-template-columns: 1fr auto;
  align-items: center;
  column-gap: 12px;
  row-gap: 1px;
  text-align: start;
  width: 100%;
  font: inherit;
  color: inherit;
  cursor: pointer;
  background: var(--store-card);
  border: 1.5px solid var(--store-border);
  border-radius: var(--store-radius);
  padding: 10px 14px;
  transition: border-color .15s ease, background .15s ease;
}
.lp-offer:hover { border-color: var(--store-accent); }
.lp-offer-best { border-color: var(--store-accent); background: var(--store-accent-tint); }
.lp-offer-name {
  grid-area: 1 / 1;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13.5px;
  font-weight: 800;
}
.lp-offer-tag {
  background: var(--store-accent);
  color: var(--store-accent-text);
  font-size: 9.5px;
  font-weight: 800;
  padding: 1.5px 7px;
  border-radius: 999px;
  white-space: nowrap;
}
.lp-offer-qty { grid-area: 2 / 1; font-size: 11px; color: var(--store-muted); }
.lp-offer-qty em { font-style: normal; color: var(--store-accent); font-weight: 700; }
.lp-offer-price {
  grid-area: 1 / 2;
  text-align: end;
  font-size: 16px;
  font-weight: 900;
  color: var(--store-accent);
  white-space: nowrap;
}
.lp-offer-price s {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--store-muted);
  margin-inline-end: 6px;
}
.lp-offer-unit { grid-area: 2 / 2; text-align: end; font-size: 10px; color: var(--store-muted); }

/* ── reviews ── */
.lp-reviews { display: grid; gap: 12px; }
.lp-reviews figure {
  margin: 0;
  background: var(--store-card);
  border: 1px solid var(--store-border);
  border-radius: var(--store-radius);
  padding: 16px 18px;
}
.lp-stars { display: flex; gap: 2px; color: var(--store-accent); margin-bottom: 8px; }
.lp-reviews blockquote { margin: 0; font-size: 14px; }
.lp-reviews figcaption { margin-top: 8px; font-size: 12px; font-weight: 700; color: var(--store-muted); }
/* The average, and only when the server said it is one — see MIN_SHOWN_FOR_AVERAGE. */
.lp-reviews-average { margin: 0 0 10px; font-size: 13px; color: var(--store-muted); }
.lp-reviews-average strong { font-size: 18px; color: var(--store-text); }
/* \xabمشتري مؤكَّد\xbb. Quiet on purpose: a badge that shouts reads as a sticker
   the shop printed, which is the opposite of what it is for. */
.lp-review-badge {
  display: inline-block;
  margin-inline-start: 8px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 700;
  color: var(--store-accent);
  background: var(--store-accent-tint);
  border: 1px solid var(--store-accent-border);
}

/* ── faq ── */
.lp-faq { display: grid; gap: 8px; }
.lp-faq-item {
  background: var(--store-card);
  border: 1px solid var(--store-border);
  border-radius: var(--store-radius);
  overflow: hidden;
}
.lp-faq-open { border-color: var(--store-accent-border); }
.lp-faq-item button {
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  background: none;
  border: 0;
  font: inherit;
  color: inherit;
  text-align: start;
  font-weight: 700;
  font-size: 14px;
  padding: 14px 16px;
  cursor: pointer;
}
.lp-faq-item button svg { flex: 0 0 auto; color: var(--store-muted); transition: transform .18s ease; }
.lp-faq-open button svg { transform: rotate(180deg); color: var(--store-accent); }
.lp-faq-item p { padding: 0 16px 14px; font-size: 13.5px; color: var(--store-muted); }

/* ── urgency ── */
.lp-urgency {
  max-width: 760px;
  margin: 0 auto;
  padding: 18px 20px;
  text-align: center;
  display: grid;
  gap: 10px;
  justify-items: center;
}
.lp-urgency > p { font-size: 14px; font-weight: 700; }
.lp-countdown { display: flex; align-items: center; gap: 6px; }
.lp-countdown span {
  background: var(--store-accent);
  color: var(--store-accent-text);
  font-size: 20px;
  font-weight: 900;
  font-variant-numeric: tabular-nums;
  min-width: 46px;
  padding: 7px 4px;
  border-radius: calc(var(--store-radius) / 1.6);
}
.lp-countdown i { color: var(--store-accent); font-style: normal; font-weight: 900; }
.lp-countdown-over { font-size: 13px; color: var(--store-muted); }
.lp-stock { font-size: 13px; color: var(--store-muted); }
.lp-stock strong { color: var(--store-accent); font-weight: 900; }

/* ── form ── */
.lp-form-section { max-width: 560px; }
/* The order form carries its own page gutter and its own vertical rhythm,
   because it is also dropped straight into a custom-HTML page where nothing
   else provides them. Inside a block it is not a page section, it is the
   section's content — and the two sets of padding stacked: on a 375px phone
   the card came out 271px wide, a quarter of the screen given away, which
   is what made it look squeezed and off-centre. The section owns the
   spacing here; the form just fills it. */
.lp-root #zaki-order-form { padding: 0; }

/* -- the five blocks the ten structures needed --
   Nothing here names a colour: every one is a --store-* variable, so a
   block drawn under one skin and the same block under another are the
   same shape in two palettes. No backticks in this file: it is one
   template literal. */

/* the comparison table -- two columns an eye runs across */
.lp-compare {
  width: 100%;
  max-width: 640px;
  margin: 0 auto;
  border-collapse: collapse;
  font-size: 14px;
  text-align: start;
}
.lp-compare th,
.lp-compare td {
  padding: 11px 12px;
  border-bottom: 1px solid var(--store-border);
  vertical-align: top;
}
.lp-compare thead th {
  font-size: 12px;
  font-weight: 700;
  color: var(--store-muted);
  border-bottom-width: 2px;
}
.lp-compare tbody th {
  font-weight: 600;
  color: var(--store-text);
  width: 34%;
}
.lp-compare td { color: var(--store-muted); }
/* OUR column is the one that is read, so it is the one that is lit. */
.lp-compare .lp-compare-ours {
  color: var(--store-text);
  font-weight: 600;
  background: color-mix(in srgb, var(--store-accent) 7%, transparent);
}

/* the timeline -- what happens over time, never a before-and-after photo */
.lp-timeline {
  list-style: none;
  margin: 0 auto;
  padding: 0;
  max-width: 620px;
  display: grid;
  gap: 2px;
}
.lp-timeline li {
  display: grid;
  grid-template-columns: minmax(70px, auto) 1fr;
  gap: 14px;
  padding: 12px 0;
  border-bottom: 1px solid var(--store-border);
}
.lp-timeline li:last-child { border-bottom: 0; }
.lp-timeline-when {
  font-weight: 700;
  font-size: 13px;
  color: var(--store-accent);
}
.lp-timeline-what { font-size: 14px; line-height: 1.75; color: var(--store-muted); }

/* the quiz -- three questions, shown as questions */
.lp-quiz { list-style: none; margin: 0 auto; padding: 0; max-width: 620px; display: grid; gap: 16px; }
.lp-quiz-ask { margin: 0 0 8px; font-weight: 600; font-size: 15px; }
.lp-quiz-options { display: flex; flex-wrap: wrap; gap: 8px; }
.lp-quiz-option {
  border: 1px solid var(--store-border);
  border-radius: 999px;
  padding: 6px 14px;
  font-size: 13px;
  color: var(--store-muted);
}
.lp-quiz-result {
  max-width: 620px;
  margin: 18px auto 0;
  padding: 12px 14px;
  border-radius: var(--store-radius);
  background: color-mix(in srgb, var(--store-accent) 9%, transparent);
  font-size: 14px;
  line-height: 1.8;
}

/* the objections -- the doubt said out loud before the visitor says it */
.lp-objections { max-width: 640px; margin: 0 auto; display: grid; gap: 12px; }
.lp-objection {
  border: 1px solid var(--store-border);
  border-radius: var(--store-radius);
  padding: 13px 15px;
  background: var(--store-card);
}
.lp-objection-doubt { margin: 0 0 6px; font-weight: 700; font-size: 14.5px; }
.lp-objection-answer { margin: 0; font-size: 14px; line-height: 1.8; color: var(--store-muted); }
.lp-guarantee {
  max-width: 640px;
  margin: 16px auto 0;
  padding: 13px 15px;
  border-radius: var(--store-radius);
  border: 1px solid var(--store-accent);
  font-size: 14px;
  line-height: 1.8;
  text-align: center;
}

/* how it works -- the steps, then what each ingredient does */
.lp-mechanism {
  list-style: none;
  counter-reset: lp-step;
  margin: 0 auto;
  padding: 0;
  max-width: 620px;
  display: grid;
  gap: 14px;
}
.lp-mechanism li { display: grid; gap: 4px; padding-inline-start: 38px; position: relative; }
.lp-mechanism li::before {
  counter-increment: lp-step;
  content: counter(lp-step);
  position: absolute;
  inset-inline-start: 0;
  top: 0;
  width: 26px;
  height: 26px;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: var(--store-accent);
  color: var(--store-accent-text);
  font-size: 13px;
  font-weight: 700;
}
.lp-mechanism-step { font-weight: 600; font-size: 15px; }
.lp-mechanism-text { font-size: 14px; line-height: 1.75; color: var(--store-muted); }
.lp-ingredients {
  max-width: 620px;
  margin: 22px auto 0;
  display: grid;
  gap: 2px;
}
.lp-ingredients > div {
  display: grid;
  grid-template-columns: minmax(90px, auto) 1fr;
  gap: 14px;
  padding: 10px 0;
  border-bottom: 1px solid var(--store-border);
}
.lp-ingredients > div:last-child { border-bottom: 0; }
.lp-ingredients dt { font-weight: 600; font-size: 14px; }
.lp-ingredients dd { margin: 0; font-size: 14px; line-height: 1.75; color: var(--store-muted); }

/* ── trust ── */
.lp-trust {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
  max-width: 760px;
  margin: 0 auto;
  padding: 8px 20px 30px;
}
.lp-trust > div,
.lp-trust > a {
  flex: 1 1 140px;
  display: grid;
  justify-items: var(--look-justify, center);
  gap: 3px;
  text-align: center;
  background: var(--store-card);
  border: 1px solid var(--store-border);
  border-radius: var(--store-radius);
  padding: 14px 10px;
}
/* The card carries no colour of its own: the icon is the accent (inline, in PageBlocks), and the words follow the
   block's \xabلون النص\xbb — a card in the accent turned every chosen colour into the accent. Sizes in em, so \xabأكبر\xbb and
   \xabأصغر\xbb scale the pair together instead of shrinking the title under its own subtitle. */
.lp-trust strong { font-size: .8125em; font-weight: 800; color: var(--store-text); }
.lp-trust strong + span { font-size: .71875em; color: var(--store-muted); }
/* The one item that is a page to open rather than a sentence to read. */
.lp-trust > a { text-decoration: none; color: inherit; }
.lp-trust > a span { text-decoration: underline; text-decoration-style: dotted; text-underline-offset: 3px; }

/* ── footer ── */
.lp-footer {
  border-top: 1px solid var(--store-border);
  text-align: center;
  padding: 26px 20px 28px;
  display: grid;
  gap: 14px;
  justify-items: center;
}
.lp-footer-logo { max-height: 56px; width: auto; object-fit: contain; }
.lp-footer-cols {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 18px 12px;
  width: 100%;
  max-width: 760px;
  padding-top: 14px;
  border-top: 1px solid var(--store-border);
}
.lp-footer-cols h3 {
  font-size: 13px;
  font-weight: 800;
  margin: 0 0 8px;
  padding-bottom: 6px;
  color: var(--store-text);
  border-bottom: 2px solid var(--store-accent);
  display: inline-block;
}
.lp-footer-cols ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.lp-footer-cols a {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--store-muted);
  text-decoration: none;
}
.lp-footer-cols a:hover { color: var(--store-accent); }
.lp-footer-phone {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--store-accent);
  font-weight: 800;
  font-size: 14px;
  text-decoration: none;
}
.lp-footer p { font-size: 11.5px; color: var(--store-muted); }

/* ── the bar that follows you down: the order, and a person to ask ── */
.lp-sticky-bar {
  position: fixed;
  inset-inline: 12px;
  bottom: 12px;
  z-index: 50;
  display: flex;
  align-items: stretch;
  gap: 8px;
  max-width: 520px;
  margin: 0 auto;
}
/* WhatsApp's own green, which is not the shop's accent and is not ours to
   recolour: a contact button painted in the brand's colour is the thing a
   shopper recognises without reading it. Same reason \xabone-palette\xbb lets a
   handful of third-party marks through — identity, not decoration. */
.lp-sticky-wa {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: center;
  /* 48px square: the tap target rule, and a shape the thumb finds. */
  width: 48px;
  background: #25d366;
  color: #fff;
  border-radius: var(--store-radius);
  box-shadow: 0 10px 28px -10px rgba(0, 0, 0, .45);
}
/* Its display, colours, padding and size come from the two html .lp-root rules near the end of this sheet, which
   always win inside .lp-root — the only place StickyCta is drawn. The copies that stood here could never apply. */
.lp-sticky {
  flex: 1 1 auto;
  font-weight: 800;
  text-decoration: none;
  border-radius: var(--store-radius);
  box-shadow: 0 10px 28px -10px rgba(0, 0, 0, .45);
}
.lp-sticky b { font-weight: 900; font-variant-numeric: tabular-nums; opacity: .92; }
.lp-sticky:active { transform: translateY(1px); }
/* Out of the way while the form it points at is on the screen.
   A button that says "order now" sitting on top of the order the visitor is
   already filling in is not urgency, it is an obstacle — and on a 375px
   phone it covered two of the fields. It leaves downwards and comes back
   the same way, so it reads as one object moving rather than two appearing.

   THE WHOLE BAR, not the button inside it: half a bar sliding out from
   under a contact icon that stays is two objects where there is one. */
.lp-sticky-bar {
  transition: transform .22s ease, opacity .22s ease;
}
.lp-sticky-bar[data-away] {
  transform: translateY(160%);
  opacity: 0;
  pointer-events: none;
}
@media (prefers-reduced-motion: reduce) {
  .lp-sticky-bar { transition: none; }
}
/* A movement that draws the eye, when the block asks for one — and none for a visitor whose device asks for less. */
.lp-sticky[data-motion='bounce'] { animation: lp-bounce calc(1.8s * var(--look-k, 1)) ease-in-out infinite; }
.lp-sticky[data-motion='sway'] { animation: lp-sway calc(2.2s * var(--look-k, 1)) ease-in-out infinite; }
.lp-sticky[data-speed='slow'] { --look-k: 1.7; }
.lp-sticky[data-speed='fast'] { --look-k: 0.55; }
@keyframes lp-bounce { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
@keyframes lp-sway { 0%, 100% { transform: translateX(0); } 25% { transform: translateX(-4px); } 75% { transform: translateX(4px); } }
@media (prefers-reduced-motion: reduce) { .lp-sticky[data-motion] { animation: none; } }

/* The button sends you to the form; it must not then sit on top of it,
   nor on the last line of the footer. Only when the button is there. */
.lp-root:has(.lp-sticky) .lp-form-section { padding-bottom: 80px; }
.lp-root:has(.lp-sticky) .lp-footer { padding-bottom: 86px; }

/* ═══════════════════════════════════════════════════════════════════════
   THE THREE FAMILIES — \xabعيادة\xbb \xb7 \xabعطّار\xbb \xb7 \xabترند\xbb (AUDIT.md \xa77.2)

   Three looks a customer can tell apart at a glance, and all three are
   written here as DIFFERENCES ON THE SELLING BLOCKS ONLY: the trust row,
   the objections, the questions, the offer line in the first screen, the
   clock and the bar at the bottom. Those are the blocks this stage
   redesigned, and a family that also restyled the gallery and the timeline
   would be making promises about blocks nobody has looked at yet.

   TWO RULES BIND EVERY LINE BELOW, AND THEY ARE GUARDED:

   1. A LOOK NEVER MOVES ANYTHING ANYBODY ARRANGED. There is no \xaborder\xbb,
      no \xabrow-reverse\xbb, no \xabcolumn-reverse\xbb, no \xabdirection\xbb and no
      \xabgrid-template-areas\xbb in this section. The seller arranged the
      blocks; the family decides how they are drawn, and the two are
      different jobs. \xabthe-three-families.test.ts\xbb fails the build on any
      of those properties appearing inside a \xab[data-family=…]\xbb rule.

   2. NO DECORATION BEHIND A FIGURE. Ornament belongs at a door, on an
      empty state, on a section header or a welcome card — never behind a
      price, a saving, a remaining count or a clock. So no rule here puts
      \xabcontent\xbb, a \xabbackground-image\xbb, a \xabmask\xbb, a \xabfilter\xbb, a
      \xabtext-shadow\xbb or an \xabopacity\xbb on \xab.lp-price\xbb, \xab.lp-offer-price\xbb,
      \xab.lp-countdown\xbb, \xab.lp-stock\xbb or the figure on the bar. A flat
      surface colour is not decoration and is allowed; a pattern a number
      has to be read through is.

   NO FACE IS NAMED HERE EITHER. \xa77.2 gives each family two typefaces, and
   those faces are not in this repository — the font engine and its
   licences are the storefront stage's, and downloading one to make a
   stylesheet look finished is how a build starts fetching from Google.
   What a family sets is WEIGHT, RHYTHM, SHAPE and EMPHASIS, on whatever
   face the seller's theme resolved. The faces land with the font work.
   ═══════════════════════════════════════════════════════════════════════ */

/* ── عيادة — a clinic solves a problem: no ornament, one colour, and
      every block squared off so the eye reads rather than browses. ── */
[data-family='clinic'] .lp-trust > div,
[data-family='clinic'] .lp-trust > a,
[data-family='clinic'] .lp-faq-item,
[data-family='clinic'] .lp-objection { border-radius: 6px; }
[data-family='clinic'] .lp-faq-item,
[data-family='clinic'] .lp-objection { border-inline-start: 3px solid var(--store-accent); }
[data-family='clinic'] .lp-h2 { letter-spacing: 0; }
/* The proof stands beside the claim, not under a flourish. */
[data-family='clinic'] .lp-hero-offers { border-style: solid; }

/* ── عطّار — a herbalist comes from somewhere: a dotted rule under each
      heading, a second frame around the reassurances, and longer lines
      because this family is read and not scanned. ── */
[data-family='herbal'] .lp-h2::after {
  /* ON THE HEADING, which is one of the four places ornament may sit. */
  content: '';
  display: block;
  width: 72px;
  margin: 10px auto 0;
  border-top: 2px dotted var(--store-accent-border);
}
[data-family='herbal'] .lp-trust > div,
[data-family='herbal'] .lp-trust > a {
  border-radius: 3px;
  box-shadow: inset 0 0 0 3px var(--store-page), inset 0 0 0 4px var(--store-accent-border);
}
[data-family='herbal'] .lp-prose p,
[data-family='herbal'] .lp-objection-answer { line-height: 2; }
[data-family='herbal'] .lp-objection,
[data-family='herbal'] .lp-faq-item { border-radius: 3px; }

/* ── ترند — the offer leads: heavier headings, the offer line in the first
      screen filled rather than outlined, and the bar at the bottom loud
      enough to be the thing a thumb finds without looking. ── */
[data-family='trend'] .lp-h2 { font-weight: 900; letter-spacing: -.4px; }
[data-family='trend'] .lp-hero-offers {
  background: var(--store-accent);
  border-color: var(--store-accent);
  color: var(--store-accent-text);
}
[data-family='trend'] .lp-hero-offers b,
[data-family='trend'] .lp-hero-offers em,
[data-family='trend'] .lp-hero-offers span { color: var(--store-accent-text); }
[data-family='trend'] .lp-sticky { font-size: 16px; padding-block: 15px; }
[data-family='trend'] .lp-objection,
[data-family='trend'] .lp-faq-item { border-radius: 14px; }
[data-family='trend'] .lp-urgency { font-weight: 800; }

/* ── علامة — the fourth family, and the one whose colours are not the
      shop's. A product carries its own world (store-world.ts), so a
      landing page in this family is drawn on that world: the page's
      surfaces are the deep panel, the reassurances sit on it rather than
      in boxes of their own, and the heading is the heaviest of the four
      because it is set against a photograph.

      THE OWNER'S TWO RULINGS HOLD HERE TOO. Nothing below moves anything
      — no \xaborder\xbb, no reverse, no \xabdirection\xbb — and no figure gets
      anything behind it: the price, the saving, the remaining count and
      the clock are untouched. The one ornament is a hairline UNDER A
      HEADING, which is one of the four places ornament may sit.

      WHY IT IS HERE AT ALL. \xabselling-blocks.ts\xbb says \xabعلامة\xbb is not in
      its table \xabdeliberately… a family this stage has not drawn must be
      one this stage cannot select\xbb, and the guard in
      \xabthe-three-families.test.ts\xbb enforces exactly that. This branch is
      the one that drew it: \xabalama\xbb is a shipped template now, it maps to
      \xabbrand\xbb, and so \xabbrand\xbb has to have a look here or the guard —
      correctly — refuses the pair. ── */
[data-family='brand'] .lp-h2 { font-weight: 800; }
[data-family='brand'] .lp-h2::after {
  /* ON THE HEADING. A hairline in the product's own accent, not a frame
     around anything that carries a number. */
  content: '';
  display: block;
  width: 44px;
  margin: 12px auto 0;
  border-top: 1px solid var(--store-accent);
}
[data-family='brand'] .lp-trust > div,
[data-family='brand'] .lp-trust > a {
  background: var(--store-surface);
  border-color: var(--store-border);
  border-radius: 2px;
}
[data-family='brand'] .lp-objection,
[data-family='brand'] .lp-faq-item { border-radius: 2px; background: var(--store-surface); }
[data-family='brand'] .lp-section { padding-block: 38px; }

@media (min-width: 640px) {
  .lp-benefits { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lp-gallery { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .lp-reviews { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lp-offers { grid-template-columns: repeat(auto-fit, minmax(230px, 1fr)); }
  /* The seller's own column count, now that there is room for it. */
  .lp-catalog { grid-template-columns: repeat(var(--store-cat-cols, 3), minmax(0, 1fr)); }
}
/* ─────────────────────────────────────────────────────
   WHAT A BLOCK'S OWN LOOK OVERRIDES.

   The block styles above set an absolute font-size on every heading and
   centre them, so a size or a colour put on the wrapper lost every time:
   the seller pressed أكبر, nothing moved, and there was no way to tell
   whether the control was broken or the value was wrong.

   These say: when the seller HAS chosen, that choice wins inside this
   block. em rather than px, so the wrapper's own scale still multiplies
   through and a phone still gets a phone-sized heading.
   ───────────────────────────────────────────────────── */
/* The dashboard ships a rule on html[lang=ar] h1,h2,… — specificity
   (0,1,1), which beat a plain descendant selector, so a chosen font colour
   applied to everything EXCEPT the headings it was chosen for. Matching
   that shape puts this ahead of it without reaching for !important.

   HEADINGS ARE NOT IN THIS LIST, on purpose. They are owned entirely by
   the --look-heading rule below, which falls back to 'inherit' and so
   produces exactly this result when no heading colour was chosen.

   They used to be in both. This selector is (0,3,2) and that one is
   (0,2,1) — ':is()' takes its most specific argument, and '.lp-h1' is only
   a class — so this won, forced 'inherit', and a heading colour set beside
   a body colour silently did nothing. One rule per question. */
/* Not the buttons, not a word the seller coloured by hand ([data-c]), not an item title ([data-it] — the heading
   colour owns those, below), and not anything on an accent-filled shape ([data-ink]), whose ink is part of it. */
html [data-look-color] :is(p, span, li, a, strong, em, b, blockquote, figcaption, th, td, dd):not(.lp-cta, .lp-btn, .lp-sticky, .lp-sticky-wa, [data-c], [data-it], [data-ink], [data-ink] *) {
  color: inherit;
}
[data-look-size] :is(h1, .lp-h1) { font-size: 2.1em; }
[data-look-size] :is(h2, .lp-h2) { font-size: 1.5em; }
[data-look-size] h3 { font-size: 1.2em; }
[data-look-size] :is(p, span, li, a) { font-size: 1em; }
/* Same problem as the colour: .lp-hero and .lp-h2 set text-align with a
   class, so a plain descendant rule tied and lost on source order. */
html [data-look-align] :is(h1, h2, h3, h4, p, div, section, ul, .lp-hero, .lp-h2, .lp-sub, .lp-section) {
  text-align: inherit;
}
[data-look-font] :is(h1, h2, h3, h4, p, span, li, a, button) { font-family: inherit; }
[data-look-italic] :is(h1, h2, h3, h4, p, span, li, a) { font-style: inherit; }
[data-look-weight] :is(h1, h2, h3, h4, p, span, li, a) { font-weight: inherit; }

/* A heading, a button and a paragraph are three different decisions. One
   colour for the whole block turned the words on a green button red, which
   is never what anybody means.

   Read through each variable's own FALLBACK, not through an attribute
   selector on the style text: a custom property set by React never appears
   in the style attribute string, so a [style*=--look-btn] selector matched
   nothing and every one of these silently did not apply. Unset, each falls
   back to exactly what the rule above it already said. */
html .lp-root :is(h1, h2, h3, h4, .lp-h1, .lp-h2) {
  color: var(--look-heading, inherit);
}
/* An item's own title — a benefit's name, a question, a step — is a heading to the seller. Only once a colour was
   chosen, so a page nobody styled keeps each title's own colour. */
html [data-look-it] [data-it] { color: var(--look-heading, inherit); }
/* \xabعريض\xbb and \xabكامل\xbb widen the block; its own max-width held it at the normal width whatever was chosen. A ceiling
   all the same, so a page whose template chose \xabكامل\xbb still reads as lines, not as one line across a wide screen. */
[data-look-wide] :is(.lp-section, .lp-trust, .lp-hero, .lp-urgency) { max-width: min(100%, 75rem); }
html [data-look-pad] .lp-section { padding-block: var(--look-section-pad); }
html [data-look-pad] .lp-h2 { margin-bottom: var(--look-h2-gap); }
html .lp-root :is(.lp-cta, .lp-btn, .lp-sticky) {
  background: var(--look-btn-bg, var(--store-accent));
  color: var(--look-btn-fg, var(--store-accent-text));
  padding: var(--look-btn-pad, 14px 44px);
  font-size: var(--look-btn-size, 16px);
  width: var(--look-btn-width, auto);
  display: var(--look-btn-display, inline-block);
}
/* The floating bar's button stays a centred row whatever the rule above says: as an inline-block its words and its
   price ran together (\xabاطلب الآنUSD 12\xbb) and sat against one side of the bar. Colour and size still come from above. */
html .lp-root .lp-sticky { display: flex; align-items: center; justify-content: center; gap: 10px; width: auto; text-align: center; }
`;V.FONTS.filter(e=>e.devOnly).map(e=>{let t=e.stack.split(",")[0].replace(/'/g,"").trim(),a=t.toLowerCase().replace(/\s+/g,"-");return[300,400,500,700,900].map(e=>`@font-face{font-family:'${t}';src:url('/api/dev-fonts/${a}-${e}.woff2') format('woff2');font-weight:${e};font-style:normal;font-display:swap;}`).join("\n")}).join("\n");let Z=(0,v.richTextCss)(),Q=`${Y}
${Z}`;e.s(["BLOCK_CSS",0,Y,"BLOCK_CSS_WITH_DEV_FONTS",0,Q,"fontHref",0,function(...e){let t=[...new Set(e.filter(Boolean))].map(e=>w.GOOGLE_FAMILY[e]).filter(Boolean);return 0===t.length?null:`https://fonts.googleapis.com/css2?${t.map(e=>`family=${e}`).join("&")}&display=swap`},"specimenHref",0,function(...e){let t=[...new Set(e.filter(Boolean))].map(e=>w.GOOGLE_FAMILY[e]).filter(Boolean).map(e=>e.split(":")[0]);return 0===t.length?null:`https://fonts.googleapis.com/css2?${t.map(e=>`family=${e}`).join("&")}&display=swap`}],394119)},374278,e=>{"use strict";var t=e.i(416190);let a={narrow:"min(100%, 34rem)",normal:"min(100%, 48rem)",wide:"min(100%, 64rem)",full:"100%"},r={none:"0",tight:"clamp(8px, 2vw, 16px)",normal:"clamp(20px, 5vw, 48px)",roomy:"clamp(36px, 9vw, 96px)"},i={none:{section:"0",heading:"6px"},tight:{section:"8px",heading:"10px"}},o={xs:"0.8em",s:"0.9em",m:"1em",l:"1.18em",xl:"1.4em"},l={normal:"400",medium:"600",bold:"700",black:"800"},s=Object.fromEntries(t.FONTS.filter(e=>e.google).map(e=>[e.key,e.google])),n={start:"right",center:"center",end:"left"};function d(e){return e&&/^#[0-9a-fA-F]{3,8}$/.test(e)?e:""}let c=["announcement","urgency","sticky","thankyou"],p=["hero","sticky"];function h(e){return"thankyou"===e?{box:!1,text:!1,textColor:!1,heading:!1,button:!1}:"sticky"===e?{box:!1,text:!0,textColor:!1,heading:!1,button:!0}:{box:!0,text:!0,textColor:!0,heading:!c.includes(e),button:p.includes(e)}}e.s(["GOOGLE_FAMILY",0,s,"isPlainLook",0,function(e){if(!e)return!0;let t=e.text,a=e.button,r=e.background;return(e.width??"normal")==="normal"&&(e.align??"center")==="center"&&(e.space??"normal")==="normal"&&(!r||"none"===r.kind)&&(!t||!t.font&&(!t.scale||"m"===t.scale)&&!t.weight&&!t.italic&&!t.color&&!t.headingColor)&&(!a||!a.fill&&!a.label&&(!a.size||"m"===a.size)&&!a.wide)},"lookForType",0,function(e,t,a){let r=h(e);return{...t,...r.box?{}:{width:a.width,align:a.align,space:a.space,background:a.background},text:r.text?{...t.text,...r.textColor?{}:{color:a.text.color},...r.heading?{}:{headingColor:a.text.headingColor}}:a.text,button:r.button?t.button:a.button}},"lookPartReason",0,function(e,t){return"thankyou"===e?"شكل صفحة الشكر ما بيوصل للصفحة المنشورة — بيتغيّر من قسم «بعد الطلب» بالنموذج.":"button"===t?"form"===e?"زر الطلب بياخد «لون زر التأكيد» من «الدفع» بالمتجر، وإذا ما في لون هناك بياخد اللون الأساسي للصفحة.":"هالقسم ما فيه زر.":"heading"===t?"هالقسم ما فيه عناوين — لونه من «لون النص».":"textColor"===t?"لون كلمات الزر من تبويب «الزر».":"sticky"===e?"الزر العائم مثبّت أسفل الشاشة — ما إله اتساع ولا خلفية.":"هالخيار ما بيأثّر على هالقسم."},"lookParts",0,h,"lookStyles",0,function(e){var s;let c=e??{},p=c.background??{kind:"none"},h=c.text??{},m={paddingTop:r[c.space??"normal"],paddingBottom:r[c.space??"normal"]},u=d(p.from),f=d(p.to),x=(s=p.image)&&/^\/[A-Za-z0-9/_.\-?=&]*$/.test(s)?s:"",g=0;"solid"===p.kind&&u?m.background=u:"gradient"===p.kind&&u?m.background=`linear-gradient(${p.angle??160}deg, ${u}, ${f||u})`:"image"===p.kind&&x&&(m.backgroundImage=`url("${x}")`,m.backgroundSize="cover",m.backgroundPosition="center",m.position="relative",g=Math.min(.8,Math.max(0,p.overlay??.35)));let b={maxWidth:a[c.width??"normal"],marginInline:"auto",textAlign:n[c.align??"center"],position:"relative"},y=c.align&&"center"!==c.align?n[c.align]:"";h.scale&&"m"!==h.scale&&(b.fontSize=o[h.scale]),h.weight&&(b.fontWeight=l[h.weight]),h.italic&&(b.fontStyle="italic"),h.font&&(b.fontFamily=(0,t.stackFor)(h.font)||void 0);let w=d(h.color);w?b.color=w:g>0&&(b.color="#ffffff");let v={};y&&(v["--look-justify"]=y);let k=d(h.headingColor);k&&(v["--look-heading"]=k);let j=c.button??{},z=d(j.fill),N=d(j.label);z&&(v["--look-btn-bg"]=z),N&&(v["--look-btn-fg"]=N),j.size&&"m"!==j.size&&(v["--look-btn-pad"]="s"===j.size?"10px 22px":"18px 52px",v["--look-btn-size"]="s"===j.size?"0.9em":"1.15em"),j.wide&&(v["--look-btn-width"]="100%",v["--look-btn-display"]="block");let S=i[c.space??"normal"];return S&&(v["--look-section-pad"]=S.section,v["--look-h2-gap"]=S.heading),{outer:m,inner:b,overlay:g,vars:v}}])},171747,823808,e=>{"use strict";var t=e.i(681307),a=e.i(709117),r=e.i(866772);let i=["visitor","offer"];e.s(["COUNTDOWN_SOURCES",0,i,"COUNTDOWN_SOURCE_LABEL",0,{visitor:"يدوي — مدّة تبدأ مع كل زائر",offer:"تلقائي — تاريخ انتهاء العرض"},"VISITOR_TIMER_FIX",0,"اربطه بتاريخ انتهاء حقيقي","VISITOR_TIMER_WARNING",0,"العدّاد بيرجع لكل زائر والعرض ما بينتهي"],823808);var o=e.i(416190);let l=t.z.object({kind:t.z.enum(["none","solid","gradient","image"]).default("none"),from:t.z.string().max(9).default(""),to:t.z.string().max(9).default(""),angle:t.z.number().int().min(0).max(360).default(160),image:t.z.string().max(2048).default(""),overlay:t.z.number().min(0).max(.8).default(.35)}).default({kind:"none",from:"",to:"",angle:160,image:"",overlay:.35}),s=t.z.object({font:o.fontValueSchema,scale:t.z.enum(["xs","s","m","l","xl"]).default("m"),weight:t.z.enum(["","normal","medium","bold","black"]).default(""),italic:t.z.boolean().default(!1),color:t.z.string().max(9).default(""),headingColor:t.z.string().max(9).default("")}).default({font:"",scale:"m",weight:"",italic:!1,color:"",headingColor:""}),n=t.z.object({fill:t.z.string().max(9).default(""),label:t.z.string().max(9).default(""),size:t.z.enum(["s","m","l"]).default("m"),wide:t.z.boolean().default(!1)}).default({fill:"",label:"",size:"m",wide:!1}),d=t.z.object({width:t.z.enum(["narrow","normal","wide","full"]).default("normal"),align:t.z.enum(["start","center","end"]).default("center"),space:t.z.enum(["none","tight","normal","roomy"]).default("normal"),background:l,text:s,button:n}).default({width:"normal",align:"center",space:"normal",background:{kind:"none",from:"",to:"",angle:160,image:"",overlay:.35},text:{font:"",scale:"m",weight:"",italic:!1,color:"",headingColor:""},button:{fill:"",label:"",size:"m",wide:!1}}),c={id:t.z.string().min(1),enabled:t.z.boolean().default(!0),look:d},p=t.z.object({...c,type:t.z.literal("announcement"),text:(0,r.richTextSchema)(140).default("")}),h=t.z.object({...c,type:t.z.literal("hero"),variant:t.z.enum(a.LAYOUT_SLOTS.hero).default("productFirst"),image:t.z.string().max(2048).default(""),headline:(0,r.richTextSchema)(120).default(""),subheadline:(0,r.richTextSchema)(240).default(""),showPrice:t.z.boolean().default(!0),ctaText:t.z.string().max(40).default("اطلب الآن")}),m=t.z.object({...c,type:t.z.literal("benefits"),title:(0,r.richTextSchema)(120).default(""),items:t.z.array(t.z.object({title:(0,r.richTextSchema)(80).default(""),text:(0,r.richTextSchema)(200).default("")})).max(8).default([])}),u=t.z.object({...c,type:t.z.literal("gallery"),title:(0,r.richTextSchema)(120).default(""),images:t.z.array(t.z.string().max(2048)).max(12).default([]),layout:t.z.enum(["grid","stack"]).default("grid")}),f=t.z.string().max(2048).refine(e=>""===e||/^https?:\/\//i.test(e)||/^\/[^/]/.test(e)||/^(mailto|tel):/i.test(e),"رابط غير صالح"),x=t.z.object({...c,type:t.z.literal("slider"),title:(0,r.richTextSchema)(120).default(""),images:t.z.array(t.z.string().max(2048)).max(10).default([]),autoplay:t.z.boolean().default(!0),seconds:t.z.number().int().min(2).max(10).default(4),slides:t.z.array(t.z.object({image:t.z.string().max(2048).default(""),title:t.z.string().trim().max(120).default(""),text:t.z.string().trim().max(240).default(""),button:t.z.string().trim().max(40).default(""),link:f.default("")})).max(10).optional()}),g=t.z.object({...c,type:t.z.literal("text"),title:(0,r.richTextSchema)(120).default(""),body:t.z.string().max(4e3).default("")}),b=t.z.object({...c,type:t.z.literal("offers"),title:(0,r.richTextSchema)(120).default("اختر العرض المناسب")}),y=t.z.object({...c,type:t.z.literal("reviews"),title:(0,r.richTextSchema)(120).default("آراء المشترين"),items:t.z.array(t.z.object({name:(0,r.richTextSchema)(60).default(""),text:(0,r.richTextSchema)(400).default(""),stars:t.z.number().int().min(1).max(5).default(5),source:t.z.enum(["whatsapp","facebook","call","other"]).default("other"),proofImage:t.z.string().max(2048).default(""),addedBy:t.z.string().max(80).default(""),addedAt:t.z.string().max(40).default("")})).max(12).default([])}),w=t.z.object({...c,type:t.z.literal("faq"),title:(0,r.richTextSchema)(120).default("أسئلة شائعة"),items:t.z.array(t.z.object({q:t.z.string().max(200).default(""),a:t.z.string().max(800).default("")})).max(12).default([])}),v=t.z.object({...c,type:t.z.literal("comparison"),title:(0,r.richTextSchema)(120).default("لماذا هذا وليس غيره"),oursLabel:t.z.string().max(40).default("منتجنا"),theirsLabel:t.z.string().max(40).default("البدائل"),rows:t.z.array(t.z.object({aspect:t.z.string().max(80).default(""),ours:t.z.string().max(120).default(""),theirs:t.z.string().max(120).default("")})).max(6).default([])}),k=t.z.object({...c,type:t.z.literal("timeline"),title:(0,r.richTextSchema)(120).default("ماذا يحدث مع الوقت"),points:t.z.array(t.z.object({when:t.z.string().max(40).default(""),what:t.z.string().max(240).default("")})).max(5).default([])}),j=t.z.object({...c,type:t.z.literal("quiz"),title:(0,r.richTextSchema)(120).default("أي واحد يناسبك؟"),questions:t.z.array(t.z.object({ask:t.z.string().max(120).default(""),options:t.z.array(t.z.string().max(60)).max(4).default([])})).max(3).default([]),result:(0,r.richTextSchema)(240).default("")}),z=t.z.object({...c,type:t.z.literal("objections"),title:(0,r.richTextSchema)(120).default("ممكن تكون عم تفكر…"),items:t.z.array(t.z.object({doubt:t.z.string().max(160).default(""),answer:t.z.string().max(600).default("")})).max(6).default([]),guarantee:(0,r.richTextSchema)(240).default("")}),N=t.z.object({...c,type:t.z.literal("mechanism"),title:(0,r.richTextSchema)(120).default("كيف يشتغل"),steps:t.z.array(t.z.object({title:t.z.string().max(80).default(""),text:t.z.string().max(240).default("")})).max(5).default([]),ingredients:t.z.array(t.z.object({name:t.z.string().max(60).default(""),does:t.z.string().max(160).default("")})).max(8).default([])}),S=t.z.object({...c,type:t.z.literal("urgency"),text:(0,r.richTextSchema)(140).default(""),countdown:t.z.enum(i).default("visitor"),minutes:t.z.number().int().min(0).max(1440).default(0),showRealStock:t.z.boolean().default(!1)}),T=t.z.object({...c,type:t.z.literal("form"),title:(0,r.richTextSchema)(120).default("أكمل الطلب"),subtitle:(0,r.richTextSchema)(240).default("املأ بياناتك ويتواصل معك فريقنا للتأكيد"),formStyle:t.z.enum(["card","compact"]).default("card"),offerStyle:t.z.enum(["cards","radio","select"]).default("cards"),whatsappAfter:t.z.boolean().default(!0),whatsappLabel:t.z.string().max(40).default("أكّد طلبك على واتساب"),whatsappMessage:t.z.string().max(300).default("مرحباً، بدّي أأكّد طلبي رقم {رقم_الطلب}"),whatsappNumber:t.z.string().max(30).regex(/^[+0-9 ()-]*$/).default(""),whatsappAutoOpen:t.z.boolean().default(!1),whatsappWhen:t.z.enum(["now","end","delay"]).default("now"),whatsappDelay:t.z.number().int().min(1).max(120).default(5),whatsappLook:t.z.enum(["outline","solid","green","floating"]).default("outline"),whatsappShape:t.z.enum(["curved","pill","square"]).default("curved"),whatsappWide:t.z.boolean().default(!1),whatsappColor:t.z.string().regex(/^(#[0-9a-fA-F]{6})?$/).default(""),whatsappIcon:t.z.boolean().default(!1),whatsappPulse:t.z.boolean().default(!1),submitLabel:t.z.string().max(40).default("تأكيد الطلب"),afterOrderFlow:t.z.enum(["together","sequence"]).default("together"),afterOrderBanner:t.z.enum(["none","congrats","countdown"]).default("none"),afterOrderBannerText:t.z.string().max(80).default("مبروك! حابين نهديك عرض خاص قبل ما نجهّز طلبك"),upsellLook:t.z.enum(["card","banner","compact"]).default("card"),crossSellLook:t.z.enum(["list","cards"]).default("list")}),E=t.z.object({...c,type:t.z.literal("trust"),items:t.z.array(t.z.object({title:(0,r.richTextSchema)(40).default(""),text:(0,r.richTextSchema)(80).default("")})).max(4).default([])}),O=t.z.object({...c,type:t.z.literal("footer"),text:(0,r.richTextSchema)(200).default(""),phone:t.z.string().max(40).default(""),logo:t.z.string().max(2048).default(""),columns:t.z.array(t.z.object({title:t.z.string().max(60).default(""),links:t.z.array(t.z.object({label:t.z.string().max(60).default(""),url:f.default("")})).max(8).default([])})).max(4).default([])}),A=t.z.object({...c,type:t.z.literal("thankyou"),title:t.z.string().max(80).default("تم تسجيل طلبك بنجاح"),message:t.z.string().max(400).default("سنتواصل معك قريبًا لتأكيد الطلب.")}),C=t.z.object({...c,type:t.z.literal("sticky"),text:t.z.string().max(40).default("اطلب الآن"),showPrice:t.z.boolean().default(!0),motion:t.z.enum(["none","bounce","sway"]).default("none"),motionSpeed:t.z.enum(["slow","normal","fast"]).default("normal")}),q=t.z.object({...c,type:t.z.literal("catalog"),title:(0,r.richTextSchema)(120).default("تسوّق من المتجر"),source:t.z.enum(["pages","products","both"]).default("pages"),columns:t.z.number().int().min(2).max(4).default(3),cardSize:t.z.enum(["sm","md","lg"]).default("md"),showPrice:t.z.boolean().default(!0),showCategories:t.z.boolean().default(!0),limit:t.z.number().int().min(0).max(60).default(0),sort:t.z.enum(["shelf","newest","best","priceAsc"]).default("shelf")}),R=t.z.discriminatedUnion("type",[p,h,x,m,u,g,b,y,w,v,k,j,z,N,S,T,E,O,C,A,q]),I=t.z.array(R).max(40);function L(e){let t=`${e}-${Math.random().toString(36).slice(2,8)}`,a={announcement:{text:"توصيل مجاني لجميع المحافظات"},hero:{headline:"",subheadline:"",image:"",showPrice:!0,ctaText:"اطلب الآن"},slider:{title:"",images:[],autoplay:!0,seconds:4},benefits:{title:"لماذا هذا المنتج؟",items:[{title:"جودة مضمونة",text:""},{title:"توصيل سريع",text:""},{title:"دفع عند الاستلام",text:""}]},gallery:{title:"صور المنتج",images:[]},catalog:{title:"تسوّق من المتجر",source:"pages",columns:3,cardSize:"md",showPrice:!0,showCategories:!0,limit:0},text:{title:"",body:""},offers:{title:"اختر العرض المناسب"},reviews:{title:"آراء المشترين",items:[{name:"",text:"",stars:5}]},faq:{title:"أسئلة شائعة",items:[{q:"",a:""}]},comparison:{title:"لماذا هذا وليس غيره",oursLabel:"منتجنا",theirsLabel:"البدائل",rows:[{aspect:"",ours:"",theirs:""}]},timeline:{title:"ماذا يحدث مع الوقت",points:[{when:"",what:""}]},quiz:{title:"أي واحد يناسبك؟",questions:[{ask:"",options:["",""]}],result:""},objections:{title:"ممكن تكون عم تفكر…",items:[{doubt:"",answer:""}],guarantee:""},mechanism:{title:"كيف يشتغل",steps:[{title:"",text:""}],ingredients:[{name:"",does:""}]},urgency:{text:"",minutes:0,showRealStock:!1},form:{title:"أكمل الطلب",subtitle:"املأ بياناتك ويتواصل معك فريقنا للتأكيد"},trust:{items:[]},footer:{text:"",phone:"",logo:"",columns:[{title:"عن المتجر",links:[{label:"",url:""}]},{title:"الشروط والسياسات",links:[{label:"",url:""}]}]},sticky:{text:"اطلب الآن",showPrice:!0},thankyou:{title:"تم تسجيل طلبك بنجاح",message:"سنتواصل معك قريبًا لتأكيد الطلب."}};return R.parse({id:t,type:e,enabled:!0,...a[e]})}e.s(["COD_LINE",0,"ادفع عند الاستلام — لا حاجة لبطاقة","LOCKED_SECTIONS",0,["form","sticky"],"SECTION_HINT",0,{announcement:"سطر واحد فوق الصفحة كلها",hero:"أول ما يراه الزائر: صورة وعنوان وسعر",slider:"صور تتقلّب وحدها، ويسحبها الزائر بإصبعه",benefits:"لماذا يشتري — أسطر قصيرة لا فقرات",gallery:"صور إضافية للمنتج",text:"شرح مطوّل بخط الصفحة",offers:"عروض الكميات — تُدار من تبويب العروض",reviews:"تجارب مشترين سابقين",faq:"الأسئلة التي تمنع الشراء",comparison:"منتجك والبدائل — بلا ذكر علامة منافسة بالاسم",timeline:"ما يحدث مع الوقت — بدل صور قبل وبعد",quiz:"ثلاثة أسئلة ثم توصية — ثلاث ضغطات كحد أقصى",objections:"الشكوك التي تمنع الطلب، مسمّاة ومجابة",mechanism:"الخطوات والمكوّنات، وما يفعله كل واحد",urgency:"عدّاد وقت وملاحظة مخزون حقيقية",form:"مكان النموذج في الصفحة",trust:"ثلاث طمأنات تحت الزر",footer:"شعار وروابط صفحات وحقوق",sticky:"يلاحق الزائر وينقله لتعبئة البيانات",thankyou:"ما يقرؤه الزبون بعد إرسال الطلب",catalog:"صفحات الهبوط ومنتجات هذا المتجر — بالحجم والترتيب اللذين تختارهما"},"SECTION_LABEL",0,{announcement:"شريط إعلان",hero:"الواجهة",slider:"سلايدر صور",benefits:"المميزات",gallery:"معرض الصور",text:"نص وشرح",offers:"العروض",reviews:"آراء المشترين",faq:"أسئلة شائعة",comparison:"جدول مقارنة",timeline:"خط زمني",quiz:"اختبار قصير",objections:"الاعتراضات وجوابها",mechanism:"كيف يشتغل",urgency:"تحفيز",form:"نموذج الطلب",trust:"ضمانات",footer:"التذييل",sticky:"زر عائم",thankyou:"صفحة الشكر",catalog:"معروضات المتجر"},"SINGLETON",0,["announcement","hero","offers","form","trust","footer","urgency","sticky","thankyou"],"ensureForm",0,function(e){var t="form";if(e.some(e=>e.type===t&&e.enabled))return e;let a=e.find(e=>e.type===t);return a?e.map(e=>e.id===a.id?{...e,enabled:!0}:e):[...e,L(t)]},"landingSectionSchema",0,R,"landingSectionsSchema",0,I,"newSection",0,L,"parseSections",0,function(e){let t="string"==typeof e?function(e){try{return JSON.parse(e)}catch{return null}}(e):e;if(!Array.isArray(t))return[];let a=[],r=new Set;for(let e of t){let t=R.safeParse(e);t.success&&(r.has(t.data.id)||(r.add(t.data.id),a.push(t.data)))}return a},"starterSections",0,function(){return["announcement","hero","offers","benefits","form","trust","footer"].map(L)}],171747)},709117,e=>{"use strict";let t=Object.freeze({header:["minimal","searchFirst","split","stacked","transparent"],hero:["productFirst","offerStrip","categoryTiles","editorial","slider","splitProof","worldFirst"],categoryNav:["chips","tiles","sidebar","dropdown"],productCard:["portrait","square","wide","compact","tile","world"],categoryPage:["grid2","grid3","list","mixed"],productPage:["gallerySide","galleryTop","sticky"],cart:["drawer","page"]}),a=Object.freeze({categoryPage:Object.freeze({mixed:"grid3"}),cart:Object.freeze({drawer:"page"})});e.s(["LAYOUT_SLOTS",0,t,"effectiveVariant",0,function(e,t){return a[e]?.[t]??t},"liveVariants",0,function(e){return t[e].filter(t=>!a[e]?.[t])},"retiredNoteAr",0,function(e,t){let r=a[e]?.[t];return r?`هذا القالب يحمل \xab${t}\xbb وهو خيار متقاعد لم يعد يُبنى — المتجر يعرض \xab${r}\xbb بدلاً منه.`:null}])},546186,e=>{"use strict";var t=e.i(171747),a=e.i(416190);let r=(e,t,a)=>({type:e,look:t,fields:a}),i=(e,t)=>({background:t?{kind:"gradient",from:e,to:t,angle:160}:{kind:"solid",from:e}}),o={space:"roomy"},l={space:"tight"},s=[{key:"classic",label:"الصفحة الكاملة",hint:"الأكثر استخداماً — تصلح لأي منتج، وفيها كل ما يحتاجه المتردّد",swatch:"#b8256e",theme:{accent:"#b8256e",mood:"clean",font:"tajawal",corners:"soft"},bricks:[r("announcement"),r("hero",o),r("offers"),r("benefits"),r("form"),r("trust"),r("reviews"),r("faq"),r("footer")]},{key:"short",label:"قصيرة وسريعة",hint:"للإعلانات المدفوعة — من الصورة إلى الطلب بأقل عدد خطوات",swatch:"#16a34a",theme:{accent:"#16a34a",mood:"clean",font:"cairo",corners:"soft"},bricks:[r("hero",{...o,button:{size:"l",wide:!0}}),r("benefits",l),r("form"),r("trust",l),r("sticky")]},{key:"urgent",label:"عرض ينتهي",hint:"عدّاد ونُدرة — للحملات ذات مدّة، والمواسم",swatch:"#ef4444",theme:{accent:"#ef4444",mood:"bold",font:"changa",corners:"sharp"},bricks:[r("announcement",{},{text:"العرض ينتهي قريباً — الكمية محدودة"}),r("hero",o),r("urgency",{...i("#fef2f2"),space:"normal"}),r("offers"),r("form"),r("trust",l),r("sticky"),r("footer")]},{key:"luxury",label:"فاخر",hint:"للعطور والساعات والهدايا الغالية — مساحات واسعة وخط كلاسيكي",swatch:"#1c1917",theme:{accent:"#a98545",mood:"warm",font:"aref",corners:"sharp"},bricks:[r("hero",{...o,...i("#1c1917"),text:{headingColor:"#f5f0e6",color:"#d6cec0"},button:{fill:"#a98545",label:"#1c1917"}}),r("gallery",o),r("text",{...o,width:"narrow"},{title:"الحرفية",body:"اكتب هنا قصة المنتج: من صنعه، وممّ صُنع، ولماذا يستحق سعره."}),r("offers",o),r("form"),r("trust",l),r("footer",i("#1c1917"))]},{key:"health",label:"صحي ومكمّلات",hint:"حيث الطمأنة أهم من الصورة — ضمانات وأسئلة قبل الطلب",swatch:"#0d9488",theme:{accent:"#0d9488",mood:"calm",font:"almarai",corners:"soft"},bricks:[r("announcement",{},{text:"منتج أصلي — استرجاع خلال 14 يوماً"}),r("hero"),r("benefits",{},{title:"ماذا يفعل؟",items:[{title:"",text:""},{title:"",text:""},{title:"",text:""}]}),r("trust"),r("text",{width:"narrow"},{title:"طريقة الاستخدام",body:""}),r("faq"),r("offers"),r("form"),r("footer")]},{key:"beauty",label:"جمال وعناية",hint:"الصور تبيع — معرض كبير وآراء حقيقيات",swatch:"#db2777",theme:{accent:"#db2777",mood:"clean",font:"readex",corners:"soft"},bricks:[r("hero",{...i("#fdf2f8"),space:"normal"}),r("gallery",{width:"wide"}),r("benefits",l),r("reviews"),r("offers"),r("form"),r("trust",l),r("sticky")]},{key:"food",label:"طعام ومطبخ",hint:"ألوان دافئة وصور تفتح النفس",swatch:"#ea580c",theme:{accent:"#ea580c",mood:"warm",font:"marhey",corners:"soft"},bricks:[r("announcement"),r("hero",i("#fff7ed")),r("gallery"),r("benefits"),r("offers"),r("form"),r("reviews",l),r("footer")]},{key:"tech",label:"إلكترونيات",hint:"مواصفات وتفاصيل — لمن يقارن قبل أن يشتري",swatch:"#0ea5e9",theme:{accent:"#0ea5e9",mood:"bold",font:"ibm",corners:"sharp"},bricks:[r("hero",{...i("#0f172a"),text:{headingColor:"#f1f5f9",color:"#cbd5e1"}}),r("benefits",{},{title:"المواصفات"}),r("gallery"),r("text",{width:"wide"},{title:"التفاصيل التقنية",body:""}),r("offers"),r("form"),r("faq"),r("trust",l),r("footer")]},{key:"fashion",label:"أزياء",hint:"صور كبيرة وكلام قليل — المقاسات في الأسئلة",swatch:"#111827",theme:{accent:"#111827",mood:"clean",font:"alexandria",corners:"sharp"},bricks:[r("hero",{...o,width:"wide"}),r("gallery",{width:"full",space:"tight"}),r("offers"),r("faq",{},{title:"المقاسات والتبديل"}),r("form"),r("trust",l),r("sticky")]},{key:"gift",label:"هدايا ومناسبات",hint:"للأعياد والمواسم — عرض واضح وعدّاد",swatch:"#7c3aed",theme:{accent:"#7c3aed",mood:"warm",font:"messiri",corners:"soft"},bricks:[r("announcement",{},{text:"توصيل قبل المناسبة — اطلب مبكراً"}),r("hero",i("#faf5ff","#f3e8ff")),r("offers"),r("urgency"),r("gallery",l),r("form"),r("trust",l),r("footer")]},{key:"sport",label:"رياضة ولياقة",hint:"تباين عالٍ وخط عريض — نبرة تحفيزية",swatch:"#facc15",theme:{accent:"#facc15",mood:"bold",font:"baloo",corners:"sharp"},bricks:[r("hero",{...o,...i("#111827"),text:{headingColor:"#facc15",color:"#e5e7eb"},button:{fill:"#facc15",label:"#111827",size:"l",wide:!0}}),r("benefits",{},{title:"النتيجة"}),r("reviews"),r("offers"),r("form"),r("sticky"),r("footer",i("#111827"))]},{key:"kids",label:"أطفال",hint:"ألوان لطيفة وخط مستدير — والأم تقرأ الضمانات",swatch:"#38bdf8",theme:{accent:"#38bdf8",mood:"clean",font:"baloo",corners:"soft"},bricks:[r("hero",i("#f0f9ff")),r("gallery"),r("benefits"),r("trust",{},{items:[{title:"آمن للأطفال",text:""},{title:"دفع عند الاستلام",text:""},{title:"استرجاع سهل",text:""}]}),r("offers"),r("form"),r("faq"),r("footer")]},{key:"service",label:"خدمة أو اشتراك",hint:"لا صور منتج — الشرح والأسئلة هما البيع",swatch:"#475569",theme:{accent:"#475569",mood:"calm",font:"vazir",corners:"soft"},bricks:[r("hero",{space:"normal"}),r("text",{width:"narrow",space:"roomy"},{title:"كيف تعمل الخدمة؟",body:""}),r("benefits",{},{title:"ماذا تشمل؟"}),r("faq"),r("offers"),r("form"),r("trust",l),r("footer")]},{key:"proof",label:"الدليل أولاً",hint:"لمنتج له زبائن كثر — الآراء قبل السعر",swatch:"#059669",theme:{accent:"#059669",mood:"clean",font:"rubik",corners:"soft"},bricks:[r("announcement",{},{text:"أكثر من 1000 عميل"}),r("hero",{space:"normal"}),r("reviews",{...i("#f0fdf4"),space:"roomy"}),r("benefits"),r("gallery",l),r("offers"),r("form"),r("trust",l),r("footer")]},{key:"blank",label:"ابدأ فارغاً",hint:"الواجهة والنموذج فقط — ابنِ الباقي بنفسك",swatch:"#9aa4b2",theme:{},bricks:[r("hero"),r("form")]}];e.s(["PAGE_TEMPLATES",0,s,"buildTemplate",0,function(e){let r=s.find(t=>t.key===e)??s[s.length-1],i=r.bricks.map(e=>{let a=(0,t.newSection)(e.type);var r=e.fields?{...a,...e.fields}:a,i=e.look;if(!i)return r;let o=r.look,l={...o};for(let[e,t]of Object.entries(i))l[e]=t&&"object"==typeof t&&!Array.isArray(t)?{...o[e]??{},...t}:t;return{...r,look:l}});return{sections:t.landingSectionsSchema.parse(i),theme:a.landingThemeSchema.parse({...a.DEFAULT_THEME,...r.theme})}}])},866772,e=>{"use strict";var t=e.i(681307),a=e.i(416190);let r=[{key:"a",label:"لون الهوية",css:"var(--store-accent)"},{key:"0",label:"أسود",css:"#111827"},{key:"1",label:"أبيض",css:"#ffffff"},{key:"2",label:"رمادي",css:"#697586"},{key:"3",label:"أخضر",css:"#16a34a"},{key:"4",label:"أزرق",css:"#0ea5e9"},{key:"5",label:"برتقالي",css:"#f59e0b"},{key:"6",label:"أحمر",css:"#ef4444"},{key:"7",label:"بنفسجي",css:"#7c3aed"}],i=[{key:"xs",label:"أصغر",em:"0.75em"},{key:"s",label:"صغير",em:"0.87em"},{key:"l",label:"كبير",em:"1.2em"},{key:"xl",label:"أكبر",em:"1.5em"}],o=new Set(r.map(e=>e.key)),l=new Set(i.map(e=>e.key)),s=new Set(["b","i","u","s","mark","span","br"]),n={"data-c":e=>o.has(e),"data-s":e=>l.has(e),"data-f":e=>a.FONT_KEYS.includes(e)||a.UPLOADED_FONT_RE.test(e)},d=/&(?:[a-zA-Z][a-zA-Z0-9]{1,30}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/y;function c(e){let t="";for(let a=0;a<e.length;a++){let r=e[a];if("<"===r){t+="&lt;";continue}if(">"===r){t+="&gt;";continue}if("&"===r){d.lastIndex=a;let r=d.exec(e);if(r){t+=r[0],a+=r[0].length-1;continue}t+="&amp;";continue}t+=r}return t}function p(e){if(!e)return"";let t=String(e).slice(0,4e3),a=[],r=[],i=0;for(;i<t.length;){let e,o=t.indexOf("<",i);if(-1===o){a.push(c(t.slice(i)));break}o>i&&a.push(c(t.slice(i,o)));let l=t.indexOf(">",o);if(-1===l){a.push(c(t.slice(o)));break}let d=t.slice(o+1,l).trim();if(i=l+1,d.startsWith("/")){let e=d.slice(1).trim().toLowerCase();if(!s.has(e))continue;let t=r.lastIndexOf(e);if(-1===t)continue;for(let e=r.length-1;e>=t;e--)a.push(`</${r[e]}>`);r.length=t;continue}let p=/^([a-z0-9]+)/i.exec(d);if(!p)continue;let h=p[1].toLowerCase();if(!s.has(h))continue;if("br"===h){a.push("<br />");continue}if(r.length>=6)continue;let m=[],u=/([a-z-]+)\s*=\s*"([^"]*)"|([a-z-]+)\s*=\s*'([^']*)'/gi;for(;e=u.exec(d);){let t=(e[1]||e[3]||"").toLowerCase(),a=e[2]??e[4]??"",r=n[t];r&&r(a)&&m.push(`${t}="${a}"`)}("span"!==h||0!==m.length)&&(r.push(h),a.push(`<${h}${m.length?" "+m.join(" "):""}>`))}for(let e=r.length-1;e>=0;e--)a.push(`</${r[e]}>`);return a.join("")}e.s(["MARK_COLORS",0,r,"MARK_SIZES",0,i,"isRich",0,function(e){return!!(e&&/<\/?[a-z]/i.test(e))},"richTextCss",0,function(){let e=r.map(e=>`.lp-root [data-c="${e.key}"]{color:${e.css};}`).join("\n"),t=i.map(e=>`.lp-root [data-s="${e.key}"]{font-size:${e.em};}`).join("\n");return`${e}
${t}
/* The highlighter uses the theme's own pale tint, so it cannot clash with
   the page it is drawn on — and the text keeps its own colour. */
.lp-root mark{background:var(--store-accent-tint);color:inherit;padding:0 .15em;border-radius:.2em;}
.lp-root u{text-decoration-thickness:.08em;text-underline-offset:.15em;}`},"richTextSchema",0,function(e){return t.z.string().max(Math.min(4e3,4*e+300)).transform(p).refine(t=>(!t?"":String(t).replace(/<br\s*\/?>/gi," ").replace(/<[^>]*>/g,"").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&").replace(/\s+/g," ").trim()).length<=e,{message:`النص أطول من ${e} حرفاً`})},"sanitizeRich",0,p])}]);