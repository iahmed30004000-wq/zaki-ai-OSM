module.exports=[755681,777064,980180,a=>{"use strict";var b=a.i(164831);let c=(0,b.default)("eye",[["path",{d:"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",key:"1nclc0"}],["circle",{cx:"12",cy:"12",r:"3",key:"1v7zrd"}]]);a.s(["Eye",0,c],755681);let d=(0,b.default)("eye-off",[["path",{d:"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",key:"ct8e1f"}],["path",{d:"M14.084 14.158a3 3 0 0 1-4.242-4.242",key:"151rxh"}],["path",{d:"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",key:"13bj9a"}],["path",{d:"m2 2 20 20",key:"1ooewy"}]]);a.s(["EyeOff",0,d],777064);let e=(0,b.default)("trash-2",[["path",{d:"M10 11v6",key:"nco0om"}],["path",{d:"M14 11v6",key:"outv1u"}],["path",{d:"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6",key:"miytrc"}],["path",{d:"M3 6h18",key:"d0wm0j"}],["path",{d:"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",key:"e791ji"}]]);a.s(["Trash2",0,e],980180)},590629,587263,908275,489970,630653,58347,242719,642546,a=>{"use strict";var b=a.i(164831);let c=(0,b.default)("pencil",[["path",{d:"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",key:"1a8usu"}],["path",{d:"m15 5 4 4",key:"1mk7zo"}]]);a.s(["Pencil",0,c],590629);let d=(0,b.default)("copy-plus",[["line",{x1:"15",x2:"15",y1:"12",y2:"18",key:"1p7wdc"}],["line",{x1:"12",x2:"18",y1:"15",y2:"15",key:"1nscbv"}],["rect",{width:"14",height:"14",x:"8",y:"8",rx:"2",ry:"2",key:"17jyea"}],["path",{d:"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2",key:"zix9uf"}]]);a.s(["CopyPlus",0,d],587263);let e=(0,b.default)("clipboard-copy",[["rect",{width:"8",height:"4",x:"8",y:"2",rx:"1",ry:"1",key:"tgr4d6"}],["path",{d:"M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2",key:"4jdomd"}],["path",{d:"M16 4h2a2 2 0 0 1 2 2v4",key:"3hqy98"}],["path",{d:"M21 14H11",key:"1bme5i"}],["path",{d:"m15 10-4 4 4 4",key:"5dvupr"}]]);a.s(["ClipboardCopy",0,e],908275);let f=(0,b.default)("clipboard-paste",[["path",{d:"M11 14h10",key:"1w8e9d"}],["path",{d:"M16 4h2a2 2 0 0 1 2 2v1.344",key:"1e62lh"}],["path",{d:"m17 18 4-4-4-4",key:"z2g111"}],["path",{d:"M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 1.793-1.113",key:"bjbb7m"}],["rect",{x:"8",y:"2",width:"8",height:"4",rx:"1",key:"ublpy"}]]);a.s(["ClipboardPaste",0,f],489970);var g=a.i(768506),h=a.i(824610),i=a.i(156757);let j=["problemSolution","usVsThem","ugc","theHack","mechanism","transformation","offerFirst","quiz","origin","objections"],k=["cold","warm","hot","hesitant"],l=["levantine","egyptian","hassaniya","msa"],m=Object.freeze({levantine:"شامية",egyptian:"مصرية",hassaniya:"حسانية",msa:"فصحى مبسّطة"}),n=Object.freeze({deliveredCount:{module:"store-facts",export:"bestSellers"},boughtTogether:{module:"store-facts",export:"boughtTogether"},evidencedWas:{module:"price-honesty",export:"evidencedWasPrices"},verifiedRating:null,repeatRate:null});Object.keys(n).filter(a=>n[a]);let o=i.z.object({key:i.z.string().trim().regex(/^[a-z][a-zA-Z0-9]{1,29}$/,"المعرّف حروف لاتينية ويبدأ بحرف صغير"),label:i.z.string().trim().min(2).max(40),purpose:i.z.string().trim().min(10).max(160),avoid:i.z.string().trim().min(10).max(160),example:i.z.string().trim().min(3).max(600),max:i.z.number().int().min(8).max(600),at:i.z.number().int().min(0).max(13),field:i.z.string().trim().regex(/^[a-z][a-zA-Z0-9]{1,23}(\.\d{1,2}\.[a-z][a-zA-Z0-9]{1,23})?$/,"الحقل اسمٌ، أو اسمُ قائمةٍ ورقمُ صفٍّ واسمُ عمود مثل points.0.when"),required:i.z.boolean().default(!0),mayContainDigits:i.z.boolean().default(!1)}).strict();i.z.partialRecord(i.z.enum(l),i.z.string());let p=i.z.object({everyNSections:i.z.number().int().min(0).max(6),stickyOnMobile:i.z.literal(!0)}).strict(),q=i.z.object({priceWithOffer:i.z.literal(!0),orderButton:i.z.literal(!0),codLine:i.z.literal(!0),trust:i.z.string().refine(a=>null!=n[a],{message:"دليلٌ لا يخدمه محرّك الحقائق"})}).strict(),r=i.z.object({id:i.z.string().trim().regex(/^[a-z][a-z0-9-]{1,23}$/),name:i.z.string().trim().min(2).max(40),forWhom:i.z.string().trim().min(8).max(80),adFramework:i.z.enum(j),temperature:i.z.enum(k),length:i.z.enum(["short","medium","long"]),sequence:i.z.array(i.z.enum(Object.keys(h.SECTION_LABEL))).min(3).max(14),heroKind:i.z.string().trim().min(2).max(24),slots:i.z.array(o).min(1).max(24),ctaRhythm:p,proofAt:i.z.array(i.z.number().int().min(0).max(13)).min(1).max(5),proofKinds:i.z.array(i.z.string()).min(1).max(5),firstScreen:q}).strict().superRefine((a,b)=>{let c=(a,c=[])=>b.addIssue({code:"custom",message:a,path:c});for(let b of(a.sequence.includes("form")||c("بنية بلا نموذج طلب — الصفحة هدفها واحد وهو الطلب",["sequence"]),a.sequence.includes("sticky")||c("زر الطلب الثابت مطلوب بكل بنية",["sequence"]),a.sequence.includes("footer")||c("التذييل القانوني مطلوب — بدونه لا تقبل المنصّات الإعلان",["sequence"]),"hero"!==a.sequence[0]&&c("البنية تبدأ بالبطل — الزائر وصل من إعلان ولا يبحث عن البداية",["sequence",0]),["hero","form","footer","sticky"]))a.sequence.filter(a=>a===b).length>1&&c(`\xab${h.SECTION_LABEL[b]}\xbb مرّة واحدة في الصفحة`,["sequence"]);for(let b of a.proofKinds)void 0===n[b]?c(`دليلٌ غير معروف: ${b}`,["proofKinds"]):null===n[b]&&c(`دليلٌ لا يخدمه شيء بعد: ${b}`,["proofKinds"]);for(let b of a.proofAt)b>=a.sequence.length&&c("موضع دليل خارج التسلسل",["proofAt"]);let d=a.slots.map(a=>a.key);new Set(d).size!==d.length&&c("خانتان بنفس المعرّف",["slots"]);let e=a.slots.map(a=>`${a.at}.${a.field}`);for(let[b,d]of(new Set(e).size!==e.length&&c("خانتان تكتبان نفس الحقل من نفس القسم",["slots"]),a.slots.entries()))d.mayContainDigits&&d.max<=40&&c("خانة قصيرة تقبل أرقاماً — هنا يُكتب الادّعاء",["slots",b,"mayContainDigits"]),[...d.example].length>d.max&&c(`المثال أطول من حدّ الخانة (${[...d.example].length} > ${d.max})`,["slots",b,"example"]),d.at>=a.sequence.length?c("خانة تشير إلى قسم خارج التسلسل",["slots",b,"at"]):d.at>=0&&["sticky","footer"].includes(a.sequence[d.at])&&c("خانة تكتب في الأثاث الثابت — الزر العائم والتذييل ليسا نصّ البائع",["slots",b,"at"]),!d.mayContainDigits&&/[0-9٠-٩]/.test(d.example)&&c("المثال فيه رقم وخانته لا تقبل الأرقام",["slots",b,"example"]);let f=["sticky","footer"],g=a.sequence.filter(a=>!f.includes(a)).length,i={short:[3,6],medium:[6,9],long:[8,12]}[a.length];(g<i[0]||g>i[1])&&c(`بنية \xab${a.length}\xbb بـ${g} أقسام محتوى — الطول والتسلسل لا يتفقان`,["length"])});function s(a){let b=r.safeParse(a);if(!b.success){let c=a?.id??"?";throw Error(`بنية \xab${c}\xbb لا تحترم العقد: ${b.error.issues.map(a=>a.message).join(" · ")}`)}return b.data}function t(a,b){return a&&(a[b]?.trim()||a.msa?.trim())||""}function u(a){let b=h.landingSectionSchema.safeParse(a);return b.success?b.data:a}Object.freeze({comparison:"جدول «منتجنا / البدائل» — «نحن مقابل هم»",timeline:"خط زمني: الأسبوع الأول · الثالث · الثامن — «رحلة التحوّل»",quiz:"ثلاثة أسئلة بضغطة ثم التوصية — «الاختبار»",objections:"«ممكن تكون عم تفكر…» × خمسة اعتراضات وجوابها",mechanism:"رسم كيف يشتغل، والمكوّنات وما يفعله كل واحد — «العلم خلفه»"}),a.s(["AD_FRAMEWORKS",0,j,"DIALECTS",0,l,"DIALECT_LABEL",0,m,"VISITOR_TEMPERATURES",0,k,"copyIn",0,t,"fillMissingFields",0,u,"shippedStructure",0,s,"structureToSections",0,function(a,b,c,d){let e=a.sequence.map(a=>d(a)),f=new Set;for(let d of a.slots){let a=e[d.at];if(!a)continue;let g=t(b[d.key],c);if(!g)continue;let h=[...g].slice(0,d.max).join("");f.add(d.at);let[i,j,k]=d.field.split(".");if(void 0===j){a[i]=h;continue}let l=Array.isArray(a[i])?a[i]:[],m=Number(j);for(;l.length<=m;)l.push({});l[m]={...l[m],[k]:h},a[i]=l}return e.map((a,b)=>f.has(b)?u(a):a)}],630653);let v=s({id:"problem-solution",name:"المشكلة ← الحل",forWhom:"زائر بارد شاف إعلاناً يعرض مشكلته",adFramework:"problemSolution",temperature:"cold",length:"medium",sequence:["hero","text","text","text","text","reviews","offers","form","sticky","footer"],heroKind:"problem",slots:[{key:"heroTitle",label:"عنوان البطل",purpose:"يكرّر خطّاف الإعلان بنفس الكلمات — الزائر يتعرّف على نفسه بأول سطر",avoid:"لا رقم كادّعاء، ولا وعد بالشفاء، ولا اسم علامة منافسة",example:"تعبان من وجع ضهرك كل صبح؟",max:40,at:0,field:"headline"},{key:"heroSub",label:"سطر تحت العنوان",purpose:"يسمّي المشكلة بدقّة أكثر، ويُلمّح أنّ لها حلاً — بلا بيع بعد",avoid:"لا تبدأ بالبيع هنا، ولا تذكر السعر — السعر في العرض",example:"مش لازم تعيش معه. في طريقة أبسط ممّا جرّبت.",max:90,at:0,field:"subheadline"},{key:"whyItHurts",label:"ليش المشكلة بتتعب",purpose:"يشرح كلفة المشكلة اليومية بلغة الزائر — نوم، شغل، أولاد",avoid:"لا تخويف ولا ذكر أمراض ولا إحصاءات مخترعة",example:"بتقوم تعبان، بتقعد بالشغل مش مركّز، وبآخر النهار ما بقي فيك تلعب مع ولادك.",max:320,at:1,field:"body"},{key:"whatFailed",label:"المحاولات الفاشلة",purpose:"يسمّي ما جرّبه الزائر وليش ما نفع — يبني الثقة بالاعتراف",avoid:"لا تذمّ منتجاً باسمه، ولا تقل إنّ كلّ شي غيرك غش",example:"جرّبت المسكّنات، بتريّح ساعتين وبترجع. وجرّبت الكمّادات، بتريّح وإنت قاعد بس.",max:320,at:2,field:"body"},{key:"theSolution",label:"الحل",purpose:"يقدّم المنتج كجواب على ما سبق بالضبط، بجملة واحدة واضحة",avoid:"لا وعد بنتيجة بوقت محدّد، ولا كلمة «يشفي» ولا «مضمون 100٪»",example:"حزام بيسند أسفل الضهر وإنت واقف وقاعد، فالعضلة بترتاح وهي شغّالة.",max:200,at:3,field:"body"},{key:"howItWorks",label:"كيف بيشتغل",purpose:"ثلاث خطوات على الأكثر، كل وحدة فعل يقدر الزائر يتخيّله",avoid:"لا شرح علمي طويل — من يريد التفصيل عنده الأسئلة الشائعة",example:"بتلبسه فوق الأواعي، بتظبط الشدّ مرة وحدة، وبتنساه.",max:240,at:4,field:"body"}],ctaRhythm:{everyNSections:3,stickyOnMobile:!0},proofAt:[5],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),w=s({id:"offer-first",name:"العرض أولاً",forWhom:"زائر ساخن جاي من إعلان عرض — يعرف المنتج وبدّو السعر",adFramework:"offerFirst",temperature:"hot",length:"short",sequence:["hero","offers","text","reviews","urgency","form","sticky","footer"],heroKind:"offer",slots:[{key:"heroTitle",label:"عنوان البطل",purpose:"يقول العرض نفسه الذي وعد به الإعلان، بنفس صياغته",avoid:"لا تخالف ما قاله الإعلان — الزائر جاي على وعد محدّد",example:"قطعتين بسعر وحدة، لليوم",max:40,at:0,field:"headline"},{key:"heroSub",label:"سطر تحت العنوان",purpose:"يقول باختصار شو المنتج، لمن نسي أو وصل من إعلان صورة",avoid:"لا تشرح المنتج هنا — سطر واحد وبس",example:"حزام سند الضهر، مقاس واحد بيناسب الكل.",max:90,at:0,field:"subheadline"},{key:"whyShort",label:"ليش المنتج — باختصار",purpose:"ثلاث فوائد قصيرة لمن يحتاج تأكيداً أخيراً قبل الطلب",avoid:"لا تعيد بيع المنتج من الصفر — الزائر شبه مقتنع",example:"بيسند وإنت واقف، ما بيبيّن تحت الأواعي، وبينغسل بالغسّالة.",max:240,at:2,field:"body"},{key:"urgencyLine",label:"سطر الإلحاح",purpose:"يقول بصدق لمتى العرض — الوقت من انتهاء حقيقي والمخزون من الجرد",avoid:"لا عدّاد يرجع يبلّش مع التحديث، ولا «آخر قطعة» وهي مش آخر قطعة",example:"العرض لنهاية الأسبوع، وبعدها بيرجع السعر العادي.",max:120,at:4,field:"text"}],ctaRhythm:{everyNSections:2,stickyOnMobile:!0},proofAt:[3],proofKinds:["deliveredCount","evidencedWas"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),x=s({id:"origin",name:"القصة",forWhom:"زائر بارد — الثقة تُبنى من الجذور قبل البيع",adFramework:"origin",temperature:"cold",length:"long",sequence:["hero","text","text","text","gallery","faq","reviews","offers","form","sticky","footer"],heroKind:"story",slots:[{key:"heroTitle",label:"عنوان البطل",purpose:"جملة من القصة نفسها — ليست شعاراً ولا وصفاً للمنتج",avoid:"لا تخترع قصة. إن لم تكن حقيقية فاستعمل بنية ثانية.",example:"جدّتي كانت تعملُه بإيدها",max:40,at:0,field:"headline"},{key:"heroSub",label:"سطر تحت العنوان",purpose:"يربط القصة بالمنتج في سطر، بلا بيع",avoid:"لا سعر ولا عرض هنا — القارئ ما زال في أول القصة",example:"نفس الوصفة، بس صرنا نعبّيها بشكل بيضل محافظ عليها.",max:90,at:0,field:"subheadline"},{key:"whereFrom",label:"من وين إجا المنتج",purpose:"المكان والناس والزمن — تفاصيل يقدر القارئ يتحقّق منها",avoid:"لا ادّعاء بشهادة أو جائزة بلا ورقة، ولا «سر توارثته الأجيال»",example:"من بيت بريف حمص، كانت الخلطة تتعمل كل خريف وتتوزّع على الجيران.",max:420,at:1,field:"body"},{key:"whyWeMadeIt",label:"ليش صنعناه",purpose:"السبب الذي دفع صاحب المتجر — شخصي ومحدّد",avoid:"لا «رسالتنا أن نغيّر العالم» — جملة لا يصدّقها أحد",example:"لمّا خلصت كمية جدّتي، دوّرنا بالسوق وما لقينا شي قريب، فقرّرنا نعملها.",max:420,at:2,field:"body"},{key:"ingredients",label:"المكوّنات",purpose:"ماذا فيه وماذا يفعل كلٌّ منها — بلغة بسيطة",avoid:"لا ادّعاء علاجي لأيّ مكوّن، ولا نسبة مئوية بلا تحليل",example:"زيت زيتون للترطيب، شمع عسل ليثبّت، وزيت لوز للرائحة.",max:420,at:3,field:"body"}],ctaRhythm:{everyNSections:4,stickyOnMobile:!0},proofAt:[6],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),y=Object.freeze([v,s({id:"us-vs-them",name:"نحن مقابل هم",forWhom:"زائر دافئ يقارن قبل أن يطلب",adFramework:"usVsThem",temperature:"warm",length:"medium",sequence:["hero","comparison","text","reviews","offers","form","sticky","footer"],heroKind:"contrast",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"يسمّي الفرق الذي يهمّ المشتري، لا اسم المنتج",avoid:"لا تذكر علامة منافسة باسمها — المقارنة بالصفات لا بالأسماء",example:"الفرق إنّه بينشف بدقيقة"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يعد بأنّ المقارنة تحت هذا السطر، فيدفع للنزول",avoid:"لا تبدأ بالسعر — المشتري ما زال يقارن",example:"شوف الفرق بنفسك، صف بصف."},{key:"tableTitle",label:"عنوان الجدول",at:1,field:"title",max:60,purpose:"يؤطّر الجدول كمقارنة عادلة لا كهجوم",avoid:"لا «الأفضل بالسوق» ولا «الوحيد الذي» — ادّعاء لا يُتحقَّق منه",example:"نفس السعر، شو بيفرق؟"},{key:"row1Aspect",label:"الفرق الأول — الوجه",at:1,field:"rows.0.aspect",max:40,purpose:"الشيء الذي يقارنه الزبون أول ما يمسك الاثنين",avoid:"لا تقارن بما لا يُرى ولا يُجرَّب",example:"الإحساس على البشرة"},{key:"row1Ours",label:"الفرق الأول — عندنا",at:1,field:"rows.0.ours",max:60,purpose:"وصف قصير يقدر يتأكّد منه بنفسه",avoid:"لا مبالغة — جملة يكذّبها الاستعمال تُفقد الباقي",example:"يمتصّ بدقيقة"},{key:"row1Theirs",label:"الفرق الأول — البدائل",at:1,field:"rows.0.theirs",max:60,purpose:"ما يحصل عادةً مع غيره، بلا تسمية أحد",avoid:"لا اسم علامة، ولا «كلّهم غش»",example:"طبقة دهنيّة بتبقى"},{key:"row2Aspect",label:"الفرق الثاني — الوجه",at:1,field:"rows.1.aspect",max:40,purpose:"وجه ثانٍ مختلف عن الأول، لا إعادة صياغته",avoid:"لا تكرّر الفرق الأول بكلمات ثانية",example:"الرائحة"},{key:"row2Ours",label:"الفرق الثاني — عندنا",at:1,field:"rows.1.ours",max:60,purpose:"الحقيقة كما هي، حتى لو كانت «بلا»",avoid:"لا تحوّل غياب شيء إلى ادّعاء",example:"بلا عطر مضاف"},{key:"row2Theirs",label:"الفرق الثاني — البدائل",at:1,field:"rows.1.theirs",max:60,purpose:"المقابل الشائع، بلا تحقير",avoid:"لا تصف رائحة منتج بعينه — الوصف للعادة لا لعلامة",example:"عطر قوي"},{key:"row3Aspect",label:"الفرق الثالث — الوجه",at:1,field:"rows.2.aspect",max:40,purpose:"الوجه الذي يقرّر عنده الزبون عادةً",avoid:"لا تجعله السعر — السعر في العروض",example:"الكمّية"},{key:"row3Ours",label:"الفرق الثالث — عندنا",at:1,field:"rows.2.ours",max:60,purpose:"ما يحصل عليه فعلاً",avoid:"لا تعد بما لا تضمنه كلّ علبة",example:"يكفي شهرين"},{key:"row3Theirs",label:"الفرق الثالث — البدائل",at:1,field:"rows.2.theirs",max:60,purpose:"المعتاد في السوق",avoid:"لا تخترع رقماً لغيرك — اكتب ما تعرفه لا ما تظنّه",example:"ثلاثة أسابيع"},{key:"whyTheDifference",label:"ليش الفرق",at:2,field:"body",max:320,purpose:"يشرح سبب الفرق بشيء يقدر المشتري يتحقّق منه — خامة أو طريقة صنع",avoid:"لا تقل إنّ غيرك غشّ؛ قل ما تفعله أنت ولماذا",example:"منستعمل زبدة شيا بدل زيوت معدنية، فالملمس أخف والامتصاص أسرع."}],ctaRhythm:{everyNSections:3,stickyOnMobile:!0},proofAt:[3],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),s({id:"ugc",name:"شهادات الناس",forWhom:"زائر بارد إلى دافئ من إعلان بصوت زبون",adFramework:"ugc",temperature:"cold",length:"short",sequence:["hero","reviews","trust","offers","form","sticky","footer"],heroKind:"testimonial",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"جملة من كلام زبون حقيقي، بصياغته هو",avoid:"لا تكتب شهادة من عندك. إن لم تكن حقيقية فاستعمل بنية ثانية.",example:"ما توقّعت يفرق هالقد"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يقول من قالها ومن أين، بلا اسم كامل",avoid:"لا تنشر اسماً كاملاً ولا رقماً ولا صورةً بلا إذن صاحبها",example:"أم محمد — عمّان، طلبت الشهر الماضي"},{key:"reviewsTitle",label:"عنوان الآراء",at:1,field:"title",max:60,purpose:"يقول إنّ ما تحته كلام مشترين، لا كلام المتجر",avoid:"لا «آراء عملائنا السعداء» — صياغة تقرأ كإعلان",example:"شو حكوا الناس"}],ctaRhythm:{everyNSections:2,stickyOnMobile:!0},proofAt:[1,2],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),s({id:"the-hack",name:"الاكتشاف",forWhom:"زائر بارد يحبّ يعرف الطريقة الأبسط",adFramework:"theHack",temperature:"cold",length:"medium",sequence:["hero","text","text","mechanism","reviews","offers","form","sticky","footer"],heroKind:"discovery",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"يقدّم الاكتشاف كملاحظة بسيطة، لا كسرّ",avoid:"لا «سرّ ما بدهم إياك تعرفه» ولا وعد مبالغ — فضول صادق فقط",example:"الخطأ إنّك بتحطّه ع بشرة ناشفة"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يلمّح إلى أنّ التصحيح بسيط ومجاني في خطوة",avoid:"لا تبِع هنا — الزائر ما زال فضولياً",example:"التعديل بياخد ثانيتين وبيفرق."},{key:"whatWasWrong",label:"شو كان غلط",at:1,field:"body",max:320,purpose:"يسمّي العادة الشائعة ولماذا تضيّع الفائدة",avoid:"لا تسخر من القارئ — هو يفعلها، وهي عادة معقولة",example:"أغلبنا بيحطّه بعد ما توصل البشرة تنشف، وقتها بيكون أغلب الماء راح."},{key:"simplerWay",label:"الطريقة الأبسط",at:2,field:"body",max:320,purpose:"الخطوة المصحّحة، بجملتين على الأكثر",avoid:"لا تعِد بنتيجة بوقت محدّد",example:"حطّه والبشرة لسا رطبة من الغسيل، فبيحبس الماء مكانه."}],ctaRhythm:{everyNSections:3,stickyOnMobile:!0},proofAt:[4],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),s({id:"mechanism",name:"العلم خلفه",forWhom:"زائر دافئ يقتنع بالفهم لا بالوعد",adFramework:"mechanism",temperature:"warm",length:"long",sequence:["hero","mechanism","text","faq","reviews","trust","offers","form","sticky","footer"],heroKind:"mechanism",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"يسمّي الآلية في جملة يفهمها غير المتخصّص",avoid:"لا مصطلح علمي بلا شرح، ولا ادّعاء علاجي",example:"بيحبس الماء، ما بيضيف ماء"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يعِد بشرح كامل تحت، فيستحقّ الصفحة الطويلة",avoid:"لا تبالغ بالدقّة — ادّعاءات متواضعة ومحدّدة",example:"تحت بتلاقي كل مكوّن وشو بيعمل بالضبط."},{key:"mechanismTitle",label:"عنوان الآلية",at:1,field:"title",max:60,purpose:"يؤطّر الخطوات كشرح لا كبيع",avoid:"لا «تقنية ثورية» ولا «براءة اختراع» بلا ورقة",example:"كيف بيشتغل، خطوة خطوة"},{key:"step1Title",label:"الخطوة الأولى — الفعل",at:1,field:"steps.0.title",max:24,purpose:"فعل واحد يتخيّله الزائر",avoid:"لا مصطلح علمي في العنوان",example:"يملأ"},{key:"step1Text",label:"الخطوة الأولى — الشرح",at:1,field:"steps.0.text",max:120,purpose:"جملة تشرح الفعل بلغة يومية",avoid:"لا شرح طويل — التفصيل في الأسئلة الشائعة",example:"بيسدّ الفراغ بين خلايا السطح"},{key:"step2Title",label:"الخطوة الثانية — الفعل",at:1,field:"steps.1.title",max:24,purpose:"الفعل الذي يلي الأول منطقياً",avoid:"لا تكرّر الفعل الأول",example:"يمسك"},{key:"step2Text",label:"الخطوة الثانية — الشرح",at:1,field:"steps.1.text",max:120,purpose:"ماذا يحصل بعد الأولى",avoid:"لا وعد بنتيجة هنا — هذا شرح لا بيع",example:"بيحبس الماء داخل الطبقة"},{key:"step3Title",label:"الخطوة الثالثة — الفعل",at:1,field:"steps.2.title",max:24,purpose:"الفعل الذي يُغلق الشرح",avoid:"لا «يشفي» ولا «يعالج»",example:"يحمي"},{key:"step3Text",label:"الخطوة الثالثة — الشرح",at:1,field:"steps.2.text",max:120,purpose:"ما الذي يمنعه من الرجوع",avoid:"لا ادّعاء طبّي",example:"بيمنع الجفاف من الهواء"},{key:"ing1Name",label:"المكوّن الأول — الاسم",at:1,field:"ingredients.0.name",max:40,purpose:"اسم يعرفه الزبون أو يقدر يبحث عنه",avoid:"لا نسبة مئوية — الكتلة ترفضها",example:"سيراميد"},{key:"ing1Does",label:"المكوّن الأول — شو بيعمل",at:1,field:"ingredients.0.does",max:80,purpose:"وظيفته بجملة، لا تركيبه",avoid:"لا نسبة مئوية ولا «المكوّن النشط الأقوى»",example:"بيرمّم الحاجز"},{key:"ing2Name",label:"المكوّن الثاني — الاسم",at:1,field:"ingredients.1.name",max:40,purpose:"مكوّن ثانٍ له دور مختلف",avoid:"لا تعدّد مكوّنات بلا دور لكلّ واحد",example:"جليسرين"},{key:"ing2Does",label:"المكوّن الثاني — شو بيعمل",at:1,field:"ingredients.1.does",max:80,purpose:"دوره، ولماذا هو مع الأول",avoid:"لا تقل إنّه يضاعف أثر الأول — هذا ادّعاء لا وصف",example:"بيسحب الماء وبيثبّته"},{key:"honestLimits",label:"حدود الوعد",at:2,field:"body",max:320,purpose:"يقول بصراحة ما لا يفعله المنتج — وهذا ما يجعل الباقي مصدَّقاً",avoid:"لا تُخفِ الحدّ. القارئ الذي يكتشفه لاحقاً يرجع المنتج.",example:"ما بيعالج حساسية ولا بيبدّل علاج الطبيب. بيرطّب، وبيعمل هذا منيح."}],ctaRhythm:{everyNSections:4,stickyOnMobile:!0},proofAt:[4,5],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),s({id:"transformation",name:"رحلة التحوّل",forWhom:"زائر دافئ بدّه يعرف شو بيصير مع الوقت",adFramework:"transformation",temperature:"warm",length:"medium",sequence:["hero","timeline","text","reviews","offers","form","sticky","footer"],heroKind:"outcome",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"النتيجة كما يصفها مستخدم، لا كما يصفها إعلان",avoid:"لا وعد بمدّة محدّدة في العنوان — المدّة في الخط الزمني",example:"بشرة ما بتشدّ بعد الغسيل"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يمهّد للخطّ الزمني ويصدق بأنّ التغيّر تدريجي",avoid:"لا «نتيجة فورية» — وعد يكذّبه أوّل استعمال",example:"التغيّر بيجي على مراحل، وهاي المراحل."},{key:"timelineTitle",label:"عنوان الخط الزمني",at:1,field:"title",max:60,purpose:"يضع توقّعاً صادقاً قبل أن يقرأ المراحل",avoid:"لا صور قبل وبعد، ولا تلميح إليها",example:"شو بيصير أسبوع بعد أسبوع"},{key:"stage1When",label:"المرحلة الأولى — متى",at:1,field:"points.0.when",max:24,purpose:"مدّة قصيرة يقدر الزائر يتأكّد منها بنفسه",avoid:"لا تبدأ بيوم واحد — تغيّر بيوم لا يصدّقه أحد. والمدّة بالكلمات لا بالأرقام",example:"أول أسبوع"},{key:"stage1What",label:"المرحلة الأولى — ماذا يحدث",at:1,field:"points.0.what",max:120,purpose:"أصغر تغيّر حقيقي، وهو ما يبقي الزائر مستعملاً",avoid:"لا نتيجة كبيرة بأول أسبوع — هنا تُفقد الثقة",example:"الشدّ بعد الغسيل بيروح"},{key:"stage2When",label:"المرحلة الوسطى — متى",at:1,field:"points.1.when",max:24,purpose:"المدّة التي يبدأ عندها غيرُه يلاحظ",avoid:"لا تقفز شهوراً — الفجوة الكبيرة تقرأ كتهرّب",example:"الأسبوع الثالث"},{key:"stage2What",label:"المرحلة الوسطى — ماذا يحدث",at:1,field:"points.1.what",max:120,purpose:"تغيّر يراه غيرُه، لا هو وحده",avoid:"لا ذكر لحالة مرضية ولا لعلاجها",example:"البشرة بتتماسك والاحمرار بيقلّ"},{key:"stage3When",label:"المرحلة الأخيرة — متى",at:1,field:"points.2.when",max:24,purpose:"المدّة التي تستقرّ عندها النتيجة",avoid:"لا «للأبد» ولا «نهائياً»",example:"الأسبوع الثامن"},{key:"stage3What",label:"المرحلة الأخيرة — ماذا يحدث",at:1,field:"points.2.what",max:120,purpose:"الحالة التي تثبت عليها مع الاستمرار",avoid:"لا وعد بالشفاء ولا بنتيجة دائمة بلا استعمال",example:"الملمس بيستوي وبيثبت مع الاستعمال"},{key:"howToUse",label:"كيف تستخدمه",at:2,field:"body",max:320,purpose:"الاستعمال اليومي بثلاث خطوات على الأكثر — الالتزام هو ما يصنع النتيجة",avoid:"لا تعقّد الروتين؛ روتين من خمس خطوات لا يلتزم به أحد",example:"مرّة بالليل على بشرة رطبة، وبس. ما بدّه كريم ثاني فوقه."}],ctaRhythm:{everyNSections:3,stickyOnMobile:!0},proofAt:[3],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),w,s({id:"quiz",name:"الاختبار",forWhom:"زائر بارد — من يجيب نيّته أعلى ومرتجعاته أقل",adFramework:"quiz",temperature:"cold",length:"short",sequence:["hero","quiz","offers","form","sticky","footer"],heroKind:"question",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"سؤال يعرف الزائر جوابه عن نفسه فوراً",avoid:"لا سؤال بلاغي ولا سؤال جوابه واضح — يصير إعلاناً",example:"بشرتك بتشدّ بعد الغسيل؟"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يعِد بثلاث ضغطات فقط — وهذا الوعد هو ما يجعله يبدأ",avoid:"لا تطلب بريداً ولا رقماً قبل التوصية",example:"ثلاث أسئلة وبنقلّك أي واحد يناسبك."},{key:"quizTitle",label:"عنوان الاختبار",at:1,field:"title",max:60,purpose:"يؤكّد أنّ الأسئلة قصيرة وبلا تسجيل",avoid:"لا «اختبار علمي» ولا تشخيص — هذه توصية منتج",example:"ثلاثة أسئلة وبس"},{key:"q1",label:"السؤال الأول",at:1,field:"questions.0.ask",max:80,purpose:"سؤال عن حالته هو، يعرف جوابه بلا تفكير",avoid:"لا سؤال عن تشخيص ولا عن مرض",example:"كيف بشرتك آخر النهار؟"},{key:"q2",label:"السؤال الثاني",at:1,field:"questions.1.ask",max:80,purpose:"سؤال عن عادته، يضيّق التوصية",avoid:"لا سؤال يحرجه ولا يطلب رقماً",example:"بتستعمل كريم كل يوم؟"},{key:"q3",label:"السؤال الثالث",at:1,field:"questions.2.ask",max:80,purpose:"آخر سؤال، وبعده التوصية مباشرة",avoid:"لا تسأل رابعاً — الاختبار يصير استمارة",example:"في احمرار؟"},{key:"quizResult",label:"التوصية",at:1,field:"result",max:240,purpose:"يسمّي العرض المناسب ويُبقي الباقي ظاهراً — التوصية اقتراح لا قرار",avoid:"لا تُخفِ باقي العروض، ولا تقل إنّ غيرها لا يناسبه",example:"إذا كانت بتشدّ، ابدأ بالعبوة الكبيرة — بتكفي شهر وبتوصل أرخص."}],ctaRhythm:{everyNSections:2,stickyOnMobile:!0},proofAt:[2],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}}),x,s({id:"objections",name:"كاسر الاعتراضات",forWhom:"زائر متردّد — للمنتجات الأغلى والأجهزة",adFramework:"objections",temperature:"hesitant",length:"long",sequence:["hero","objections","text","faq","reviews","trust","offers","form","sticky","footer"],heroKind:"doubt",slots:[{key:"heroTitle",label:"عنوان البطل",at:0,field:"headline",max:40,purpose:"يقول أكبر اعتراض بصوت القارئ قبل أن يقوله هو",avoid:"لا تدافع في العنوان — سمِّ الشكّ فقط",example:"غالي؟ معك حق تسأل"},{key:"heroSub",label:"سطر تحت العنوان",at:0,field:"subheadline",max:90,purpose:"يعِد بأنّ كلّ شكّ تحته مكتوب ومجاب",avoid:"لا تعِد بخصم مقابل الثقة",example:"كل سؤال بيخطر ببالك، مكتوب تحت مع جوابه."},{key:"objectionsGuarantee",label:"الضمان",at:1,field:"guarantee",max:240,purpose:"يقول بالضبط ماذا يحدث إن لم يناسبه — مدّة وطريقة ومن يدفع الشحن",avoid:"لا «ضمان مدى الحياة» ولا شرط مخفيّ في سطر صغير",example:"ما ناسبك خلال أسبوع؟ منستلمه من عندك ومنرجّعلك المبلغ كامل."},{key:"doubt1",label:"الاعتراض الأول",at:1,field:"items.0.doubt",max:80,purpose:"أشيع سبب يمنع الشراء، بكلماته هو",avoid:"لا تصغّر الاعتراض ولا تسخر منه",example:"جرّبت كتير وما نفع"},{key:"answer1",label:"جواب الأول",at:1,field:"items.0.answer",max:200,purpose:"جواب يعترف أوّلاً ثم يفرّق",avoid:"لا تقل «هذا مختلف» بلا سبب يُفحص",example:"هاد بيشتغل على الحاجز نفسه، وبيبيّن بأسبوع."},{key:"doubt2",label:"الاعتراض الثاني",at:1,field:"items.1.doubt",max:80,purpose:"خوف من ضرر أو من عدم المناسبة",avoid:"لا تذكر حالة مرضية",example:"بشرتي حسّاسة"},{key:"answer2",label:"جواب الثاني",at:1,field:"items.1.answer",max:200,purpose:"جواب يعطيه طريقة يتأكّد بها بنفسه",avoid:"لا «مضمون 100٪» ولا «آمن تماماً»",example:"بلا عطر ولا كحول — جرّبيه على الساعد أول يوم."},{key:"doubt3",label:"الاعتراض الثالث",at:1,field:"items.2.doubt",max:80,purpose:"الاعتراض الأخير، وغالباً السعر",avoid:"لا تتهرّب منه — تركه يقرأ كأنّك تعرف أنّه محقّ",example:"السعر"},{key:"answer3",label:"جواب الثالث",at:1,field:"items.2.answer",max:200,purpose:"جواب يحوّل السعر إلى كلفة استعمال",avoid:"لا تقارن بسعر منافس باسمه",example:"العلبة بتكفي شهرين، فالكلفة باليوم أقلّ ممّا بتتوقّع."},{key:"specs",label:"المواصفات",at:2,field:"body",max:420,purpose:"الأرقام التي يقدر المشتري يقارنها — حجم ووزن ومدّة ومحتوى العلبة",avoid:"لا تضع رقماً لا تقدر تثبته على العلبة",example:"العبوة 50 مل، وزنها 120 غرام، وبتكفي شهر باستعمال مرّة بالليل.",mayContainDigits:!0}],ctaRhythm:{everyNSections:4,stickyOnMobile:!0},proofAt:[4,5],proofKinds:["deliveredCount"],firstScreen:{priceWithOffer:!0,orderButton:!0,codLine:!0,trust:"deliveredCount"}})]);a.s(["LANDING_STRUCTURES",0,y],58347);let z=[{id:"clinic",name:"عيادة",forWhom:"منتج بيحلّ مشكلة — الزائر عنده شكوى وبيدوّر على حلّ"},{id:"herbal",name:"عطّار",forWhom:"منتج طبيعي أو تراثي — القصّة أصله ومكوّناته"},{id:"trend",name:"ترند",forWhom:"منتج جمال أو شراء لحظي — الشكل والسرعة بيبيعوا"},{id:"brand",name:"علامة",forWhom:"منتج بعالم خاص — اسم لاتيني وصورة وألوان بتطلع من صورته"}];Object.freeze({views:200,pages:5}),a.s(["LANDING_FAMILIES",0,z],242719),z.map(a=>a.id),Object.freeze({lab:"clinic",pure:"clinic",herbs:"herbal",heritage:"herbal",ritual:"herbal",amber:"herbal",pulse:"trend",souq:"trend",tender:"trend",alama:"brand"});let A="الإرجاع والضمان";a.s(["lowStock",0,function(a){return"number"!=typeof a||!Number.isFinite(a)||a<=0||a>20?null:Math.floor(a)},"offersCountAr",0,function(a){return 2===a?"عرضان":a>=3&&a<=10?`${a} عروض`:`${a} عرضاً`},"trustRow",0,function(a={}){let b=[];b.push({key:"cod",title:"الدفع عند الاستلام",text:h.COD_LINE});let c=(0,g.deliveryWindowAr)(a.delivery);c&&b.push({key:"delivery",title:"مدّة التوصيل",text:c});let d=a.returns;return d&&"text"in d&&d.text.trim()?b.push({key:"returns",title:A,text:d.text.trim()}):d&&"href"in d&&d.href.trim()&&b.push({key:"returns",title:A,text:"اقرأ سياسة الاستبدال والإرجاع",href:d.href.trim()}),b}],642546)},526634,336273,18056,629202,866491,113608,a=>{"use strict";var b=a.i(164831);let c=(0,b.default)("star",[["path",{d:"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",key:"r04s7s"}]]);a.s(["Star",0,c],526634);let d=(0,b.default)("shield-check",[["path",{d:"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",key:"oel41y"}],["path",{d:"m9 12 2 2 4-4",key:"dzmm74"}]]);a.s(["ShieldCheck",0,d],336273);let e=(0,b.default)("truck",[["path",{d:"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2",key:"wrbu53"}],["path",{d:"M15 18H9",key:"1lyqi6"}],["path",{d:"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14",key:"lysw3i"}],["circle",{cx:"17",cy:"18",r:"2",key:"332jqn"}],["circle",{cx:"7",cy:"18",r:"2",key:"19iecd"}]]);a.s(["Truck",0,e],18056);let f=(0,b.default)("wallet",[["path",{d:"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1",key:"18etb6"}],["path",{d:"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4",key:"xoc0q4"}]]);a.s(["Wallet",0,f],629202);let g=(0,b.default)("phone",[["path",{d:"M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384",key:"9njp5v"}]]);a.s(["Phone",0,g],866491);let h=(0,b.default)("chevron-up",[["path",{d:"m18 15-6-6-6 6",key:"153udz"}]]);a.s(["ChevronUp",0,h],113608)},75426,933453,629256,a=>{"use strict";var b=a.i(187924),c=a.i(572131),d=a.i(752562),e=a.i(526634),f=a.i(336273),g=a.i(18056),h=a.i(629202),i=a.i(866491),j=a.i(113608),k=a.i(589027),l=a.i(755681),m=a.i(777064),n=a.i(980180),o=a.i(590629),p=a.i(587263),q=a.i(908275),r=a.i(489970),s=a.i(824610),t=a.i(642546),u=a.i(273041),v=a.i(167510),w=a.i(975292),x=a.i(834474),y=a.i(162421),z=a.i(304371),A=a.i(447067),B=a.i(376571),C=a.i(421935);function D(a){let b=a??"";return(0,v.isRich)(b)?{dangerouslySetInnerHTML:{__html:(0,v.sanitizeRich)(b)}}:{children:b}}function E({node:a}){let d={};for(let[b,c]of Object.entries(a.a??{}))d[b]=c;return c.default.createElement(a.t,d,...(a.c??[]).map((a,c)=>(0,b.jsx)(E,{node:a},c)))}function F(a,b){return a.rows.some(a=>a.cols.some(a=>a.widgets.some(b)))}function G({tpl:a,bag:d,id:e}){let f=new Set,g=a.rows.map((a,e)=>{let g=a.cols.map(a=>({col:a,nodes:a.widgets.map((a,e)=>(function(a,d,e,f){let g=c=>(0,b.jsx)("div",{className:a.cls,style:a.style,children:c},f);switch(a.k){case"heading":{if(e.has(a.slot))return null;let c=a.tag;if("price"===a.slot){if(!d.price)return null;return e.add("price"),g((0,b.jsx)(c,{className:a.hcls,style:a.hstyle,children:d.price}))}let f="headline"===a.slot?d.headline??d.title:d[a.slot];if(!f)return null;e.add(a.slot);let h=d.edit?.["headline"===a.slot&&!d.headline?"title":a.slot];return g((0,b.jsx)(c,{className:a.hcls,style:a.hstyle,"data-edit":h,...D(f)}))}case"text":{if(e.has("text")||!d.text&&!d.extra)return null;e.add("text");let c=d.text??"";return g((0,b.jsxs)("div",{className:a.tcls,style:a.tstyle,children:[c&&((0,v.isRich)(c)?(0,b.jsx)("div",{"data-edit":d.edit?.text,...D(c)}):(0,b.jsx)("p",{"data-edit":d.edit?.text,style:{whiteSpace:"pre-line"},children:c})),d.extra]}))}case"button":if(e.has("cta")||!d.cta)return null;return e.add("cta"),g((0,b.jsx)("div",{className:a.bcls,children:(0,b.jsx)(z.OrderCta,{className:a.acls,style:a.astyle,"data-edit":d.edit?.cta,children:d.cta})}));case"image":if(e.has("image"))return null;if(!d.image){if(!d.placeholders)return null;return e.add("image"),g((0,b.jsx)("div",{className:"zd-frame",children:"صورة المنتج"}))}return e.add("image"),g((0,b.jsx)("img",{src:d.image,alt:d.imageAlt??"",style:a.istyle}));case"checklist":if(e.has("lines")||!d.lines?.length)return null;return e.add("lines"),g((0,b.jsx)("ul",{style:a.ulStyle,children:d.lines.map((c,d)=>(0,b.jsxs)("li",{style:a.liStyle,children:[(0,b.jsx)("span",{style:a.markStyle,"aria-hidden":!0,children:a.mark}),(0,b.jsx)("span",{...D(c)})]},d))}));case"features":if(e.has("items")||!d.items?.length)return null;return e.add("items"),g((0,b.jsx)("div",{className:a.gcls,style:a.gstyle,children:d.items.map((c,d)=>{let e=(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("strong",{style:a.strong,...D(c.title)}),c.text&&(0,b.jsx)("span",{style:a.span,...D(c.text)})]});return(0,b.jsxs)("div",{style:a.item,children:[(0,b.jsx)("div",{style:a.icon,"aria-hidden":!0,children:a.numbered?(0,b.jsx)("span",{className:"zd-step-n",children:d+1}):c.icon??"✓"}),(0,b.jsx)("div",{children:c.href?(0,b.jsx)("a",{href:c.href,style:{color:"inherit"},children:e}):e})]},d)})}));case"faq":if(e.has("faq")||!d.faq?.length)return null;return e.add("faq"),g((0,b.jsx)("div",{className:"accordion",children:d.faq.map((c,d)=>(0,b.jsxs)("details",{className:"zd-faq",style:a.item,children:[(0,b.jsxs)("summary",{style:a.button,children:[c.q,(0,b.jsx)("span",{className:"zd-plus",style:a.plus,"aria-hidden":!0,children:a.plusText})]}),(0,b.jsx)("div",{style:{...a.answer,whiteSpace:"pre-line"},children:c.a})]},d))}));case"cta":{let c=d.banner;if(e.has("banner")||!c||!c.title&&!c.text&&!c.body)return null;e.add("banner");let f=a.htag||"h2",h=a.photo&&d.image?{backgroundImage:`url("${d.image.replace(/["\\\n\r]/g,"")}")`}:null;return g((0,b.jsxs)("div",{className:a.boxCls,style:h?{...a.box,...h}:a.box,children:[(0,b.jsx)("span",{"aria-hidden":!0,style:a.overlay}),(0,b.jsxs)("div",{style:a.inner,children:[c.title&&(0,b.jsx)(f,{style:a.h,"data-edit":d.edit?.title,...D(c.title)}),c.text&&(0,b.jsx)("p",{style:a.p,...D(c.text)}),c.body&&(0,b.jsx)("div",{style:a.p,children:c.body}),c.cta&&(0,b.jsx)(z.OrderCta,{className:"zd-cta-a",style:a.a,children:c.cta})]})]}))}case"html":{let f=a.parts.map((a,f)=>{if("deco"===a.m)return(0,b.jsx)(E,{node:a.node},f);if("marquee"===a.m){if(e.has("marquee")||!d.marquee?.length)return null;e.add("marquee");let g=e=>(0,b.jsx)("div",{className:"mx-marquee-row","aria-hidden":e||void 0,children:d.marquee.map((d,e)=>(0,b.jsxs)(c.default.Fragment,{children:[(0,b.jsx)("span",{children:d}),(0,b.jsx)("i",{"aria-hidden":"true",children:a.sep})]},e))});return(0,b.jsx)("div",{className:a.cls,style:a.style,children:(0,b.jsxs)("div",{className:"mx-marquee-track",children:[g(!1),g(!0)]})},f)}if("topbar"===a.m)return e.has("topbar")||!d.topbar?null:(e.add("topbar"),(0,b.jsxs)("nav",{className:a.cls,style:a.style,children:[(0,b.jsx)("span",{className:"mx-topbar-brand",children:d.topbar.brand}),(0,b.jsx)(z.OrderCta,{className:"mx-topbar-cta",children:"اطلب الآن"})]},f));if("kit"===a.m){if(e.has("kit")||!d.kit||d.kit.kind!==a.kind)return null;let g=function(a,c,d){if("cascade"===a.kind){let e=c.items??[];return e.length?(0,b.jsxs)("div",{className:a.cls,style:{...a.style,"--n":String(e.length)},children:[c.title&&(0,b.jsx)("div",{className:"mx-rowhead",children:(0,b.jsx)("h2",{"data-edit":"title",...D(c.title)})}),(0,b.jsx)("div",{className:"mx-cascade-row",children:e.map((a,c)=>(0,b.jsxs)("article",{className:"mx-cascade-card mx-glow",style:{"--i":String(c),"--d":String(c-(e.length-1)/2)},children:[(0,b.jsx)("div",{className:"mx-cascade-media",children:d&&(0,b.jsx)("img",{src:d,alt:"",loading:"lazy"})}),(0,b.jsx)("span",{className:"mx-cascade-icon","aria-hidden":"true",children:"✓"}),(0,b.jsx)("h3",{...D(a.title)}),a.text&&(0,b.jsx)("p",{...D(a.text)})]},c))})]}):null}if("road"===a.kind){let d=c.items??[];return d.length?(0,b.jsxs)("div",{className:a.cls,style:a.style,children:[c.title&&(0,b.jsx)("h2",{className:"mx-road-title","data-edit":"title",...D(c.title)}),(0,b.jsxs)("ol",{className:"mx-road-list",children:[(0,b.jsx)("i",{className:"mx-road-line","aria-hidden":"true",children:(0,b.jsx)("b",{})}),d.map((a,c)=>(0,b.jsxs)("li",{className:"mx-road-step",children:[(0,b.jsx)("span",{className:"mx-road-node",children:c+1}),(0,b.jsxs)("div",{className:"mx-road-card mx-glow",children:[(0,b.jsx)("h3",{...D(a.title)}),a.text&&(0,b.jsx)("p",{...D(a.text)})]})]},c))]})]}):null}if("facts"===a.kind)return c.title||c.text||c.lines?.length?(0,b.jsxs)("div",{className:a.cls,style:a.style,children:[(0,b.jsxs)("div",{className:"mx-facts-copy",children:[c.title&&(0,b.jsx)("h2",{"data-edit":"title",...D(c.title)}),c.text&&((0,v.isRich)(c.text)?(0,b.jsx)("div",{"data-edit":"body",...D(c.text)}):(0,b.jsx)("p",{"data-edit":"body",style:{whiteSpace:"pre-line"},children:c.text})),!!c.lines?.length&&(0,b.jsx)("ul",{className:"mx-checks",children:c.lines.map((a,c)=>(0,b.jsx)("li",{...D(a)},c))})]}),!!c.rings?.length&&(0,b.jsx)("div",{className:"mx-rings",children:c.rings.map((a,c)=>(0,b.jsxs)("div",{className:"mx-ring",children:[(0,b.jsxs)("svg",{viewBox:"0 0 100 100","aria-hidden":"true",children:[(0,b.jsx)("circle",{cx:"50",cy:"50",r:"44",pathLength:1}),(0,b.jsx)("circle",{className:"mx-ring-fill",cx:"50",cy:"50",r:"44",pathLength:1})]}),(0,b.jsx)("span",{className:"mx-ring-icon","aria-hidden":"true",children:a.icon}),(0,b.jsx)("span",{className:"mx-ring-label",children:a.label})]},c))})]}):null;return null}(a,d.kit,d.image);return g&&e.add("kit"),g?(0,b.jsx)(c.default.Fragment,{children:g},f):null}return null});if(!f.some(Boolean))return null;return g(f)}}})(a,d,f,e)).filter(Boolean)})).filter(a=>a.nodes.length>0);if(!g.length)return null;let h=1===g.length&&a.cols.length>1;return(0,b.jsx)("div",{className:a.cls,children:g.map(({col:a,nodes:c},d)=>(0,b.jsx)("div",{className:a.cls,style:h?{"--bpr-w":"100"}:void 0,children:c},d))},e)}).filter(Boolean);return g.length&&["headline","title","text","items","lines","faq","banner","cta","image","price","kicker","marquee","topbar","kit"].some(a=>f.has(a))?(0,b.jsx)("section",{className:a.cls,"data-zd-role":a.role,id:e,children:a.container?(0,b.jsx)("div",{className:"container",style:a.container,children:g}):g}):null}function H({plan:a,title:c,edit:d,children:e}){if(null==e||!1===e)return null;let f=a.frame,g=f?.rows.flatMap(a=>a.cols.flatMap(a=>a.widgets)).find(a=>"heading"===a.k&&"title"===a.slot),h=f?.rows[0],i=h?.cols[0],j=(0,b.jsx)("div",{className:h?.cls??"bpr-row",children:(0,b.jsxs)("div",{className:i?.cls??"bpr-col",style:{"--bpr-w":"100"},children:[c&&g&&"heading"===g.k&&(0,b.jsx)("div",{className:g.cls,style:g.style,children:(0,b.jsx)(g.tag,{className:g.hcls,style:g.hstyle,"data-edit":d,...D(c)})}),(0,b.jsx)("div",{className:"bpr-widget zd-generic",children:e})]})});return(0,b.jsx)("section",{className:f?.cls??"bpr-section","data-zd-role":"frame",children:(0,b.jsx)("div",{className:"container",style:f?.container??void 0,children:j})})}let I={cod:"💵",delivery:"🚚",returns:"🛡️"},J=["💵","🚚","🛡️"];function K({section:a,ctx:c,plan:d,plain:e}){let{first:f}=d,g=c.placeholders,h=c=>(0,b.jsx)(H,{plan:d,title:c,edit:"title",children:e({...a,title:""})});switch(a.type){case"announcement":if(!a.text)return(0,b.jsx)(b.Fragment,{children:e(a)});if(f.announce)return(0,b.jsx)(G,{tpl:f.announce,bag:{text:a.text,edit:{text:"text"}}});if(f.topbanner)return(0,b.jsx)(G,{tpl:f.topbanner,bag:{banner:{title:a.text},image:d.heroImage}});return(0,b.jsx)(b.Fragment,{children:e(a)});case"hero":{let h=f.hero;if(!h)return(0,b.jsx)(b.Fragment,{children:e(a)});let{price:i,offerLine:j}=function(a){var c,d;let e,f,g,{selected:h,shown:i,was:j}=(c=a.offers,d=a.price,f=(e=c.find(a=>a.isDefault)??c[0]??null)?e.price:d,g=e?e.listPrice??e.compareAtPrice??null:null,{selected:e,shown:f,was:g}),k=a.minorUnit??2;return{price:i>0?(0,b.jsxs)("span",{dir:"ltr",children:[null!==j&&j>i&&(0,b.jsx)("s",{className:"zd-was",children:(0,C.moneyText)(j,a.currency,k)}),(0,C.moneyText)(i,a.currency,k)]}):null,offerLine:h&&a.offers.length>0?(0,b.jsxs)(z.OrderCta,{className:"zd-offer-line",children:[(0,b.jsx)("b",{children:h.name}),h.freeQuantity>0&&(0,b.jsxs)(b.Fragment,{children:[" +",h.freeQuantity," مجاناً"]}),a.offers.length>1&&(0,b.jsxs)(b.Fragment,{children:[" · ",(0,t.offersCountAr)(a.offers.length)," — اختر عرضك"]})]}):null}}(c),k=a.headline||c.productName,l=F(h,a=>"heading"===a.k&&"kicker"===a.slot),m=F(h,a=>"checklist"===a.k),n=(c.trust??(0,t.trustRow)()).filter(a=>"cod"!==a.key).map(a=>a.title),o=l?n:[s.COD_LINE,...n],p=!l&&!m,q=a.image||void 0,r=F(h,a=>"image"===a.k),u={kicker:l?s.COD_LINE:void 0,headline:k,text:a.subheadline||void 0,extra:j||p?(0,b.jsxs)(b.Fragment,{children:[j,p&&(0,b.jsx)("p",{className:"zd-cod",children:s.COD_LINE})]}):void 0,price:a.showPrice?i:null,cta:a.ctaText||"اطلب الآن",image:q,imageAlt:k,lines:o,placeholders:g,edit:{headline:"headline",text:"subheadline",cta:"ctaText"}},v=!r&&f.image&&(q||g)?(0,b.jsx)(G,{tpl:f.image,bag:{image:q,imageAlt:k,placeholders:g}}):null,w=f.marquee?(0,b.jsx)(G,{tpl:f.marquee,bag:{marquee:d.marquee}}):null;return(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(G,{tpl:h,bag:u}),v,w]})}case"trust":{let d,g=(d=a.items.filter(a=>a.title)).length?d.map((a,b)=>({icon:J[b%J.length],title:a.title,text:a.text||void 0})):(c.trust??(0,t.trustRow)()).map(a=>({icon:I[a.key],title:a.title,text:a.text,href:a.href})),h=f.trust??f.features;return h?(0,b.jsx)(G,{tpl:h,bag:{items:g}}):(0,b.jsx)(b.Fragment,{children:e(a)})}case"benefits":{let c=a.items.filter(a=>a.title||a.text).map(a=>({title:a.title,text:a.text||void 0}));if(!c.length)return(0,b.jsx)(b.Fragment,{children:e(a)});if(f.features)return(0,b.jsx)(G,{tpl:f.features,bag:{title:a.title||void 0,items:c,edit:{title:"title"}}});if(d.kits.cascade)return(0,b.jsx)(G,{tpl:d.kits.cascade,bag:{kit:{kind:"cascade",title:a.title||void 0,items:c},image:d.heroImage}});if(d.zig.length){let a=d.heroImage;return(0,b.jsx)(b.Fragment,{children:c.map((c,e)=>(0,b.jsx)(G,{tpl:d.zig[e%d.zig.length],bag:{title:c.title,text:c.text,image:a,placeholders:g}},e))})}let i=f.why;if(i)return(0,b.jsx)(G,{tpl:i,bag:{title:a.title||void 0,lines:c.map(a=>a.title||a.text||"")}});return h(a.title)}case"text":{let e=f.statement??f.why;if(e&&a.body)return(0,b.jsx)(G,{tpl:e,bag:{title:a.title||void 0,text:a.body,edit:{title:"title",text:"body"}}});if(d.kits.facts&&a.body){let e=(c.trust??(0,t.trustRow)()).map(a=>({icon:I[a.key],label:a.title}));return(0,b.jsx)(G,{tpl:d.kits.facts,bag:{kit:{kind:"facts",title:a.title||void 0,text:a.body,rings:e}}})}return h(a.title)}case"timeline":case"mechanism":{let c="timeline"===a.type?a.points.filter(a=>a.when.trim()||a.what.trim()).map(a=>({title:a.when,text:a.what||void 0})):a.steps.filter(a=>a.title.trim()||a.text.trim()).map(a=>({title:a.title,text:a.text||void 0}));if(!c.length||"mechanism"===a.type&&a.ingredients.some(a=>a.name.trim()))return h(a.title);if(f.steps)return(0,b.jsx)(G,{tpl:f.steps,bag:{title:a.title||void 0,items:c,edit:{title:"title"}}});if(d.kits.road)return(0,b.jsx)(G,{tpl:d.kits.road,bag:{kit:{kind:"road",title:a.title||void 0,items:c}}});if(f.features)return(0,b.jsx)(G,{tpl:f.features,bag:{title:a.title||void 0,items:c,edit:{title:"title"}}});return h(a.title)}case"faq":case"objections":{let c="faq"===a.type?a.items.filter(a=>a.q.trim()).map(a=>({q:a.q,a:a.a})):a.items.filter(a=>a.doubt.trim()).map(a=>({q:a.doubt,a:a.answer})),e=f.faq;if(!e||!c.length)return h(a.title);let g="objections"===a.type&&a.guarantee.trim()?a.guarantee:null;return(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(G,{tpl:e,bag:{title:a.title||void 0,faq:c,edit:{title:"title"}}}),g&&(0,b.jsx)(H,{plan:d,children:(0,b.jsx)("p",{className:"lp-guarantee",...D(g)})})]})}case"urgency":{let d=f.cta;if(!d)return(0,b.jsx)(b.Fragment,{children:e(a)});let g="offer"===a.countdown?!!c.offerEndsAt:a.minutes>0,h=a.showRealStock?(0,t.lowStock)(c.stock):null;if(!a.text&&!g&&null===h)return null;let i=g||null!==h?e({...a,text:""}):null;return(0,b.jsx)(G,{tpl:d,bag:{banner:{title:a.text||void 0,body:i,cta:"اطلب الآن"}}})}case"form":{let e=f.cta,g=e&&(a.title||a.subtitle)?(0,b.jsx)(G,{tpl:e,bag:{banner:{title:a.title||void 0,text:a.subtitle||void 0}}}):null;return(0,b.jsxs)(b.Fragment,{children:[g,(0,b.jsx)("section",{className:"zd-order-section",style:d.skin.orderBg?{background:d.skin.orderBg}:void 0,children:(0,b.jsxs)("div",{className:"container",children:[!g&&a.title&&(0,b.jsx)("h2",{className:"lp-h2","data-edit":"title",...D(a.title)}),!g&&a.subtitle&&(0,b.jsx)("p",{className:"lp-sub","data-edit":"subtitle",...D(a.subtitle)}),c.form]})})]})}case"footer":return(0,b.jsx)("footer",{className:"zd-footer",children:(0,b.jsx)("div",{className:"container",children:e(a)})});case"sticky":case"thankyou":return(0,b.jsx)(b.Fragment,{children:e(a)});default:return h("title"in a?a.title:void 0)}}function L(a){let b=a??"";return(0,v.isRich)(b)?{dangerouslySetInnerHTML:{__html:(0,v.sanitizeRich)(b)}}:{children:b}}function M({section:a,children:c}){let{outer:d,inner:e,overlay:f,vars:g}=(0,u.lookStyles)(a.look);if((0,u.isPlainLook)(a.look))return(0,b.jsx)(b.Fragment,{children:c});let h=a.look?.text;return(0,b.jsxs)("div",{style:{...d,...g},"data-look-color":e.color?"":void 0,"data-look-it":e.color||g["--look-heading"]?"":void 0,"data-look-wide":a.look?.width==="wide"||a.look?.width==="full"?"":void 0,"data-look-size":h?.scale&&"m"!==h.scale?"":void 0,"data-look-align":a.look?.align&&"center"!==a.look.align?"":void 0,"data-look-font":h?.font?"":void 0,"data-look-italic":h?.italic?"":void 0,"data-look-weight":h?.weight?"":void 0,"data-look-pad":void 0!==g["--look-section-pad"]?"":void 0,children:[f>0&&(0,b.jsx)("div",{"aria-hidden":!0,style:{position:"absolute",inset:0,background:`rgba(0,0,0,${f})`}}),(0,b.jsx)("div",{style:e,children:c})]})}function N({section:a,ctx:c,lead:f=!1}){switch(a.type){case"announcement":if(!a.text)return c.building?(0,b.jsx)(P,{label:"شريط إعلان — اكتب جملة قصيرة"}):null;return(0,b.jsx)("div",{className:"lp-announce","data-edit":"text",style:a.look?.text?.color?{color:"inherit"}:void 0,...L(a.text)});case"hero":return(0,b.jsx)(R,{section:a,ctx:c});case"slider":{let d=(a.slides??[]).filter(a=>a.image);if(d.length)return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(B.Slider,{images:d.map(a=>a.image),captions:d,autoplay:a.autoplay,seconds:a.seconds})});let e=a.images.filter(Boolean);if(!e.length){if(!c.building)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(P,{label:"صور متحركة — ارفع صورة أو أكثر"})})}return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(B.Slider,{images:e,autoplay:a.autoplay,seconds:a.seconds})})}case"thankyou":if(!c.building)return null;return(0,b.jsx)("section",{className:"lp-section",children:(0,b.jsxs)("div",{style:{border:"2px dashed var(--store-accent-border)",borderRadius:"var(--store-radius)",padding:"22px 16px",textAlign:"center",background:"var(--store-accent-tint)"},children:[(0,b.jsx)("p",{style:{fontSize:11,fontWeight:700,color:"var(--store-muted)"},children:"صفحة الشكر — تظهر مكان النموذج بعد إرسال الطلب"}),(0,b.jsx)("p",{style:{fontSize:16,fontWeight:800,color:"var(--store-text)",marginTop:8},children:a.title||"تم تسجيل طلبك بنجاح"}),(0,b.jsx)("p",{style:{fontSize:12.5,color:"var(--store-muted)",marginTop:4,whiteSpace:"pre-line"},children:a.message||"سنتواصل معك قريبًا لتأكيد الطلب."})]})});case"benefits":{let c=a.items.map((a,b)=>({item:a,at:b})).filter(({item:a})=>a.title||a.text);if(!c.length)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)("ul",{className:"lp-benefits",children:c.map(({item:a,at:c})=>(0,b.jsxs)("li",{children:[(0,b.jsx)("span",{className:"lp-benefit-mark","aria-hidden":!0,children:(0,b.jsx)(d.Check,{size:15,strokeWidth:3})}),(0,b.jsxs)("div",{children:[(0,b.jsx)("strong",{"data-it":"","data-edit":`items.${c}.title`,...L(a.title)}),a.text&&(0,b.jsx)("p",{"data-edit":`items.${c}.text`,...L(a.text)})]})]},c))})})}case"gallery":{let d=a.images.filter(Boolean);if(!d.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)("div",{className:"lp-gallery",children:[0,1,2].map(a=>(0,b.jsx)(Q,{label:"صورة",ratio:1},a))})})}return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)("div",{className:"lp-gallery","data-layout":a.layout,children:d.map((a,c)=>(0,b.jsx)("img",{src:a,alt:"",loading:f&&0===c?"eager":"lazy",fetchPriority:f&&0===c?"high":void 0},c))})})}case"catalog":{var g;let d=c.catalog,e=d?.items??[],f="both"===a.source?e:e.filter(b=>b.kind===("pages"===a.source?"page":"product")),h=function(a,b){if("shelf"===b)return a;let c=a.map((a,b)=>({item:a,i:b})),d=a=>c.sort((b,c)=>{let d=a(b.item),e=a(c.item);return null===d&&null===e?b.i-c.i:null===d?1:null===e?-1:d-e||b.i-c.i}).map(a=>a.item);return d("newest"===b?a=>void 0===a.addedAt?null:-a.addedAt:"priceAsc"===b?a=>null!==a.price&&a.price>0?a.price:null:a=>void 0===a.sold?null:-a.sold)}(d?.activeCategory?f.filter(a=>a.categoryId===d.activeCategory):f,a.sort??"shelf"),i=a.limit>0?h.slice(0,a.limit):h,j=a.sort&&"shelf"!==a.sort&&!a.title.replace(/<[^>]*>/g,"").trim()?(g=a.sort,"newest"===g?i.every(a=>void 0!==a.addedAt)?"وصل حديثاً":"مختارات":"priceAsc"===g?"الأقل سعراً":"best"===g?i.length>0&&i.every(a=>void 0!==a.sold)?"الأكثر مبيعاً":"مختارات":""):a.title;if(0===i.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:j,children:(0,b.jsx)("div",{className:`lp-catalog lp-catalog-${a.cardSize}`,style:{"--store-cat-cols":a.columns},children:[0,1,2].map(a=>(0,b.jsxs)("span",{className:"lp-catalog-card",children:[(0,b.jsx)("span",{className:"lp-catalog-media",children:(0,b.jsx)("span",{className:"lp-catalog-noimg","data-letter":"؟","aria-hidden":!0})}),(0,b.jsxs)("span",{className:"lp-catalog-body",children:[(0,b.jsx)("span",{className:"lp-catalog-name",children:"اسم المنتج أو الصفحة"}),(0,b.jsxs)("span",{className:"lp-catalog-price",dir:"ltr",children:["0 ",c.currency]})]})]},a))})})}let k=a.showCategories&&(d?.categories.length??0)>0?d.categories:[];return(0,b.jsxs)(O,{title:j,children:[k.length>0&&(0,b.jsx)("div",{className:"lp-catalog-cats",children:[{id:"",name:"الكل"},...k].map(a=>{let c=(d.activeCategory??"")===a.id,e=d.categoryHref?d.categoryHref(a.id||null):null,f=`lp-catalog-cat${c?" is-on":""}`;return e?(0,b.jsx)("a",{href:e,className:f,"aria-current":c?"true":void 0,"data-ink":c?"":void 0,children:a.name},a.id):(0,b.jsx)("span",{className:f,"data-ink":c?"":void 0,children:a.name},a.id)})}),(0,b.jsx)("div",{className:`lp-catalog lp-catalog-${a.cardSize}`,style:{"--store-cat-cols":a.columns},children:i.map(d=>(0,b.jsxs)("a",{href:d.href,className:"lp-catalog-card",children:[(0,b.jsxs)("span",{className:"lp-catalog-media",children:["page"===d.kind&&(0,b.jsx)("span",{className:"lp-catalog-tag","data-ink":"",children:"عرض خاص"}),d.image?(0,b.jsx)("img",{src:d.image,alt:"",loading:"lazy"}):(0,b.jsx)("span",{className:"lp-catalog-noimg","data-letter":(d.name??"").trim().charAt(0)||"—","aria-hidden":!0})]}),(0,b.jsxs)("span",{className:"lp-catalog-body",children:[(0,b.jsx)("span",{className:"lp-catalog-name",children:d.name}),a.showPrice&&null!==d.price&&d.price>0&&(0,b.jsxs)("span",{className:"lp-catalog-price",dir:"ltr",children:[d.price.toLocaleString("en-US",{maximumFractionDigits:2})," ",c.currency]})]})]},`${d.kind}-${d.id}`))})]})}case"text":{let d=a.body.trim(),e=!!a.title.replace(/<[^>]*>/g,"").trim();if(!d&&!e&&!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:d?(0,b.jsx)("div",{className:"lp-prose","data-edit":"body","data-edit-plain":"",children:d.split(/\n{2,}/).map((a,c)=>(0,b.jsx)("p",{children:a},c))},d):c.placeholders&&(0,b.jsx)("div",{className:"lp-prose","data-edit":"body","data-edit-plain":"","data-edit-empty":"",children:(0,b.jsx)("p",{style:{opacity:.55},children:"اكتب النص هنا…"})},"empty")})}case"offers":if(!c.offers.length)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(w.OfferCards,{offers:c.offers,currency:c.currency})});case"reviews":{let d=c.reviews?.items??[],f=a.items.map((a,b)=>({r:a,at:b})).filter(({r:a})=>a.text.trim());if(d.length)return(0,b.jsxs)(O,{title:a.title,children:[c.reviews?.showAverage&&null!==c.reviews.average&&(0,b.jsxs)("p",{className:"lp-reviews-average",children:[(0,b.jsx)("strong",{children:c.reviews.average})," من 5 — ",c.reviews.count," تقييم من مشترين"]}),(0,b.jsxs)("div",{className:"lp-reviews",children:[d.map(a=>(0,b.jsxs)("figure",{children:[(0,b.jsx)("div",{className:"lp-stars","aria-label":`${a.rating} من 5`,children:Array.from({length:5},(c,d)=>(0,b.jsx)(e.Star,{size:13,fill:d<a.rating?"currentColor":"none",strokeWidth:1.5},d))}),(0,b.jsx)("blockquote",{children:a.text}),(0,b.jsxs)("figcaption",{children:[[a.firstName,a.city].filter(Boolean).join(" · "),(0,b.jsx)("span",{className:"lp-review-badge",children:"مشتري مؤكَّد"})]})]},a.id)),f.map(({r:a,at:c})=>(0,b.jsxs)("figure",{children:[(0,b.jsx)("div",{className:"lp-stars","aria-label":`${a.stars} من 5`,children:Array.from({length:5},(c,d)=>(0,b.jsx)(e.Star,{size:13,fill:d<a.stars?"currentColor":"none",strokeWidth:1.5},d))}),(0,b.jsx)("blockquote",{"data-edit":`items.${c}.text`,...L(a.text)}),a.name&&(0,b.jsx)("figcaption",{"data-edit":`items.${c}.name`,...L(a.name)})]},`m${c}`))]})]});if(!f.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(P,{label:"آراء العملاء — تضيف آراءً حقيقية من زبائنك"})})}return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)("div",{className:"lp-reviews",children:f.map(({r:a,at:c})=>(0,b.jsxs)("figure",{children:[(0,b.jsx)("div",{className:"lp-stars","aria-label":`${a.stars} من 5`,children:Array.from({length:5},(c,d)=>(0,b.jsx)(e.Star,{size:13,fill:d<a.stars?"currentColor":"none",strokeWidth:1.5},d))}),(0,b.jsx)("blockquote",{"data-edit":`items.${c}.text`,...L(a.text)}),a.name&&(0,b.jsx)("figcaption",{"data-edit":`items.${c}.name`,...L(a.name)})]},c))})})}case"faq":{let d=a.items.filter(a=>a.q.trim());if(!d.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(P,{label:"الأسئلة الشائعة — تكتب أسئلتك وأجوبتك"})})}return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(y.FaqList,{items:d})})}case"comparison":{let d=a.rows.filter(a=>a.aspect.trim());if(!d.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(P,{label:"جدول المقارنة — تكتب الفروق التي يقدر الزبون يتحقّق منها"})})}return(0,b.jsx)(O,{title:a.title,children:(0,b.jsxs)("table",{className:"lp-compare",children:[(0,b.jsx)("thead",{children:(0,b.jsxs)("tr",{children:[(0,b.jsx)("th",{}),(0,b.jsx)("th",{className:"lp-compare-ours",children:a.oursLabel}),(0,b.jsx)("th",{children:a.theirsLabel})]})}),(0,b.jsx)("tbody",{children:d.map((a,c)=>(0,b.jsxs)("tr",{children:[(0,b.jsx)("th",{scope:"row","data-it":"",children:a.aspect}),(0,b.jsx)("td",{className:"lp-compare-ours",children:a.ours}),(0,b.jsx)("td",{children:a.theirs})]},c))})]})})}case"timeline":{let d=a.points.filter(a=>a.when.trim()||a.what.trim());if(!d.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(P,{label:"خط زمني — متى، وماذا يحدث"})})}return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)("ol",{className:"lp-timeline",children:d.map((a,c)=>(0,b.jsxs)("li",{children:[(0,b.jsx)("span",{className:"lp-timeline-when","data-it":"",children:a.when}),(0,b.jsx)("span",{className:"lp-timeline-what",children:a.what})]},c))})})}case"quiz":{let d=a.questions.filter(a=>a.ask.trim());if(!d.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(P,{label:"ثلاثة أسئلة — كل واحد بخيارين أو ثلاثة"})})}return(0,b.jsxs)(O,{title:a.title,children:[(0,b.jsx)("ol",{className:"lp-quiz",children:d.map((a,c)=>(0,b.jsxs)("li",{children:[(0,b.jsx)("p",{className:"lp-quiz-ask","data-it":"",children:a.ask}),(0,b.jsx)("div",{className:"lp-quiz-options",children:a.options.filter(Boolean).map((a,c)=>(0,b.jsx)("span",{className:"lp-quiz-option",children:a},c))})]},c))}),a.result.trim()&&(0,b.jsx)("p",{className:"lp-quiz-result",...L(a.result)})]})}case"objections":{let d=a.items.filter(a=>a.doubt.trim());if(!d.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(P,{label:"الاعتراضات — ما يمنع الطلب، وجوابه"})})}return(0,b.jsxs)(O,{title:a.title,children:[(0,b.jsx)("div",{className:"lp-objections",children:d.map((a,c)=>(0,b.jsxs)("div",{className:"lp-objection",children:[(0,b.jsx)("p",{className:"lp-objection-doubt","data-it":"",children:a.doubt}),(0,b.jsx)("p",{className:"lp-objection-answer",children:a.answer})]},c))}),a.guarantee.trim()&&(0,b.jsx)("p",{className:"lp-guarantee",...L(a.guarantee)})]})}case"mechanism":{let d=a.steps.filter(a=>a.title.trim()||a.text.trim()),e=a.ingredients.filter(a=>a.name.trim());if(!d.length&&!e.length){if(!c.placeholders)return null;return(0,b.jsx)(O,{title:a.title,children:(0,b.jsx)(P,{label:"الخطوات والمكوّنات — وما يفعله كل واحد"})})}return(0,b.jsxs)(O,{title:a.title,children:[d.length>0&&(0,b.jsx)("ol",{className:"lp-mechanism",children:d.map((a,c)=>(0,b.jsxs)("li",{children:[(0,b.jsx)("span",{className:"lp-mechanism-step","data-it":"",children:a.title}),(0,b.jsx)("span",{className:"lp-mechanism-text",children:a.text})]},c))}),e.length>0&&(0,b.jsx)("dl",{className:"lp-ingredients",children:e.map((a,c)=>(0,b.jsxs)("div",{children:[(0,b.jsx)("dt",{"data-it":"",children:a.name}),(0,b.jsx)("dd",{children:a.does})]},c))})]})}case"urgency":return(0,b.jsx)(T,{section:a,ctx:c});case"form":return(0,b.jsxs)("section",{className:"lp-section lp-form-section",children:[a.title&&(0,b.jsx)("h2",{className:"lp-h2","data-edit":"title",...L(a.title)}),a.subtitle&&(0,b.jsx)("p",{className:"lp-sub","data-edit":"subtitle",...L(a.subtitle)}),c.form]});case"trust":return(0,b.jsx)(S,{section:a,ctx:c});case"footer":{let d=a.columns.map((a,b)=>({col:a,at:b,links:a.links.map((a,b)=>({link:a,li:b})).filter(({link:a})=>a.label&&a.url)})).filter(({col:a,links:b})=>a.title||b.length),e=c.store?.logo||a.logo,f=c.store?.phone||a.phone;return(0,b.jsxs)("footer",{className:"lp-footer",children:[e&&(0,b.jsx)("img",{src:e,alt:c.store?.name??"",className:"lp-footer-logo"}),d.length>0&&(0,b.jsx)("nav",{className:"lp-footer-cols",children:d.map(({col:a,at:c,links:d})=>(0,b.jsxs)("div",{children:[a.title&&(0,b.jsx)("h3",{"data-edit":`columns.${c}.title`,...L(a.title)}),(0,b.jsx)("ul",{children:d.map(({link:a,li:d})=>(0,b.jsx)("li",{children:(0,b.jsx)("a",{href:a.url,target:"_blank",rel:"noopener noreferrer nofollow","data-edit":`columns.${c}.links.${d}.label`,children:a.label})},d))})]},c))}),f&&(0,b.jsxs)("a",{className:"lp-footer-phone",href:`tel:${f.replace(/[^\d+]/g,"")}`,dir:"ltr",children:[(0,b.jsx)(i.Phone,{size:14}),(0,b.jsx)("span",{children:f})]}),(0,b.jsx)("p",{"data-edit":"text",...L(a.text||"جميع الحقوق محفوظة")})]})}case"sticky":return(0,b.jsxs)(b.Fragment,{children:[c.building&&(0,b.jsx)(P,{label:"الزر العائم — بيطفو أسفل الشاشة للزائر"}),(0,b.jsx)(A.StickyCta,{text:a.text,showPrice:a.showPrice,offers:c.offers,basePrice:c.price,currency:c.currency,whatsapp:c.whatsapp??null,motion:a.motion,motionSpeed:a.motionSpeed})]})}}function O({title:a,children:c}){return(0,b.jsxs)("section",{className:"lp-section",children:[a&&(0,b.jsx)("h2",{className:"lp-h2","data-edit":"title",...L(a)}),c]})}function P({label:a}){return(0,b.jsx)("div",{style:{padding:"18px 14px",textAlign:"center",border:"2px dashed var(--store-accent-border)",borderRadius:"var(--store-radius)",background:"var(--store-accent-tint)",color:"var(--store-accent)",fontSize:12,fontWeight:700},children:a})}function Q({label:a,ratio:c}){return(0,b.jsx)("div",{style:{aspectRatio:`1 / ${c}`,width:"100%",display:"flex",alignItems:"center",justifyContent:"center",gap:6,border:"2px dashed var(--store-accent-border)",borderRadius:"var(--store-radius)",background:"var(--store-accent-tint)",color:"var(--store-accent)",fontSize:12,fontWeight:700},children:a})}function R({section:a,ctx:c}){let d=a.headline||c.productName,e=c.offers.find(a=>a.isDefault)??c.offers[0]??null,f=e?e.price:c.price,g=e?e.listPrice??e.compareAtPrice??null:null;return(0,b.jsxs)("header",{className:"lp-hero","data-hero":a.variant,children:[a.image?(0,b.jsx)("img",{src:a.image,alt:d,className:"lp-hero-img"}):c.placeholders&&(0,b.jsx)(Q,{label:"صورة المنتج",ratio:.62}),(0,b.jsx)("h1",{className:"lp-h1","data-edit":"headline",...L(d)}),a.subheadline&&(0,b.jsx)("p",{className:"lp-hero-sub","data-edit":"subheadline",...L(a.subheadline)}),a.showPrice&&f>0&&(0,b.jsxs)("p",{className:"lp-price",dir:"ltr",children:[null!==g&&g>f&&(0,b.jsx)("s",{children:(0,C.moneyText)(g,c.currency,c.minorUnit??2)}),(0,C.moneyText)(f,c.currency,c.minorUnit??2)]}),e&&c.offers.length>0&&(0,b.jsxs)(z.OrderCta,{className:"lp-hero-offers","data-ink":"",children:[(0,b.jsx)("b",{children:e.name}),e.freeQuantity>0&&(0,b.jsxs)("em",{children:["+",e.freeQuantity," مجاناً"]}),c.offers.length>1&&(0,b.jsxs)("span",{children:[(0,t.offersCountAr)(c.offers.length)," — اختر عرضك"]})]}),(0,b.jsx)(z.OrderCta,{className:"lp-cta","data-edit":"ctaText",children:a.ctaText||"اطلب الآن"}),(0,b.jsx)("p",{className:"lp-hero-cod",children:s.COD_LINE})]})}function S({section:a,ctx:c}){let d=a.items.map((a,b)=>({item:a,at:b})).filter(({item:a})=>a.title),e=[h.Wallet,g.Truck,f.ShieldCheck];if(d.length)return(0,b.jsx)("div",{className:"lp-trust",children:d.map(({item:a,at:c})=>{let d=e[c%e.length];return(0,b.jsxs)("div",{children:[(0,b.jsx)(d,{size:18,style:{color:"var(--store-accent)"}}),(0,b.jsx)("strong",{"data-it":"","data-edit":`items.${c}.title`,...L(a.title)}),a.text&&(0,b.jsx)("span",{"data-edit":`items.${c}.text`,...L(a.text)})]},c)})});let i=c.trust??(0,t.trustRow)();return(0,b.jsx)("div",{className:"lp-trust","data-facts":"",children:i.map((a,c)=>{let d="cod"===a.key?h.Wallet:"delivery"===a.key?g.Truck:f.ShieldCheck,e=(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(d,{size:18,style:{color:"var(--store-accent)"}}),(0,b.jsx)("strong",{"data-it":"",children:a.title}),(0,b.jsx)("span",{children:a.text})]});return a.href?(0,b.jsx)("a",{href:a.href,children:e},c):(0,b.jsx)("div",{children:e},c)})})}function T({section:a,ctx:c}){let d=a.showRealStock?(0,t.lowStock)(c.stock):null,e="offer"===a.countdown,f=e?c.offerEndsAt??null:null,g=e?!!f:a.minutes>0;return a.text||g||null!==d?(0,b.jsxs)("div",{className:"lp-urgency",children:[a.text&&(0,b.jsx)("p",{children:a.text}),g&&(0,b.jsx)(x.Countdown,{minutes:a.minutes,id:a.id,persist:!c.building,until:f}),null!==d&&(0,b.jsxs)("p",{className:"lp-stock",children:["بقي ",(0,b.jsx)("strong",{children:d})," فقط في المخزون"]})]}):null}function U({section:a,selection:c,first:e,last:f,children:g}){let h=c.activeId===a.id,i=!a.enabled,t=c.copiedFromId===a.id;return(0,b.jsxs)("div",{role:"button",tabIndex:0,"data-block-id":a.id,onClick:b=>{b.stopPropagation(),c.onSelect(a.id)},onKeyDown:b=>{b.target===b.currentTarget&&("Enter"===b.key||" "===b.key)&&(b.preventDefault(),c.onSelect(a.id))},className:`group relative cursor-pointer outline-none transition-[box-shadow] ${h?"z-10 shadow-[inset_0_0_0_2px_#b8256e]":"hover:shadow-[inset_0_0_0_2px_#f2c9dd]"}`,children:[(0,b.jsxs)("span",{className:`pointer-events-none absolute start-2 top-2 z-20 rounded-md px-2 py-0.5 text-[10px] font-semibold text-white transition-opacity ${h?"bg-[#b8256e] opacity-100":"bg-[#121926]/70 opacity-0 group-hover:opacity-100"}`,children:[c.label(a),i&&" — مخفي"]}),(0,b.jsx)("div",{style:i?{opacity:.45}:void 0,children:g}),h&&(0,b.jsxs)("div",{"data-block-bar":!0,className:"z-30 mt-1 mb-2 flex flex-wrap items-center gap-1 rounded-lg bg-white p-1 shadow-lg ring-1 ring-[#e3e8ef]",style:{position:"sticky",bottom:8,marginInline:8,zoom:1/(c.zoom||1)},onClick:a=>a.stopPropagation(),children:[(0,b.jsx)(V,{title:"تعديل",onClick:()=>c.onEdit?.(a.id),icon:(0,b.jsx)(o.Pencil,{className:"h-3.5 w-3.5"})}),c.canDuplicate?.(a)!==!1&&(0,b.jsx)(V,{title:"تكرار",onClick:()=>c.onDuplicate?.(a.id),icon:(0,b.jsx)(p.CopyPlus,{className:"h-3.5 w-3.5"})}),(0,b.jsx)(V,{title:t?"نُسخ — الصقه على قسم ثاني":"نسخ الشكل",onClick:()=>c.onCopyLook?.(a.id),icon:t?(0,b.jsx)(d.Check,{className:"h-3.5 w-3.5"}):(0,b.jsx)(q.ClipboardCopy,{className:"h-3.5 w-3.5"})}),c.hasCopiedLook&&!t&&(0,b.jsx)(V,{title:"لصق الشكل",onClick:()=>c.onPasteLook?.(a.id),icon:(0,b.jsx)(r.ClipboardPaste,{className:"h-3.5 w-3.5"})}),(0,b.jsx)("span",{className:"mx-0.5 h-4 w-px bg-[#e3e8ef]"}),(0,b.jsx)(V,{title:"لأعلى",disabled:e,onClick:()=>c.onMove?.(a.id,-1),icon:(0,b.jsx)(j.ChevronUp,{className:"h-3.5 w-3.5"})}),(0,b.jsx)(V,{title:"لأسفل",disabled:f,onClick:()=>c.onMove?.(a.id,1),icon:(0,b.jsx)(k.ChevronDown,{className:"h-3.5 w-3.5"})}),!s.LOCKED_SECTIONS.includes(a.type)&&(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(V,{title:a.enabled?"إخفاء":"إظهار",onClick:()=>c.onToggle?.(a.id),icon:a.enabled?(0,b.jsx)(m.EyeOff,{className:"h-3.5 w-3.5"}):(0,b.jsx)(l.Eye,{className:"h-3.5 w-3.5"})}),(0,b.jsx)(V,{title:"حذف",danger:!0,onClick:()=>c.onRemove?.(a.id),icon:(0,b.jsx)(n.Trash2,{className:"h-3.5 w-3.5"})})]}),c.toolbar&&(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("span",{className:"mx-0.5 h-4 w-px bg-[#e3e8ef]"}),c.toolbar(a)]})]})]})}function V({title:a,icon:c,onClick:d,disabled:e,danger:f}){return(0,b.jsx)("button",{type:"button",title:a,"aria-label":a,disabled:e,onClick:d,className:`cursor-pointer rounded p-1 disabled:cursor-default disabled:opacity-30 ${f?"text-[#fb323f] hover:bg-[#feecee]":"text-[#364152] hover:bg-[#eef2f6]"}`,children:c})}a.s(["PageBlocks",0,function({sections:a,ctx:d,selection:e}){let f=e?a:a.filter(a=>a.enabled),g=f.slice(0,3).find(a=>"gallery"===a.type)?.id,h=d.design?function(a,b=[],c=(0,t.trustRow)()){let d={};for(let b of a.sections)d[b.role]||(d[b.role]=b);let e=a.sections.filter(a=>"zig"===a.role),f={};for(let b of a.sections){if("kit"!==b.role)continue;let a=function(a){for(let b of a.rows)for(let a of b.cols)for(let b of a.widgets){if("html"!==b.k)continue;let a=b.parts.find(a=>"kit"===a.m);if(a&&"kit"===a.m)return a}return null}(b)?.kind;a&&!f[a]&&(f[a]=b)}let g=d.features??d.why??d.steps??d.faq??d.statement??null,h=b.find(a=>"hero"===a.type),i=h&&"hero"===h.type&&h.image?h.image:void 0,j=b.filter(a=>"benefits"===a.type&&a.enabled).flatMap(a=>"benefits"===a.type?a.items.map(a=>{var b;return b=a.title,(0,v.isRich)(b)?(0,v.sanitizeRich)(b).replace(/<[^>]*>/g,"").trim():b.trim()}):[]).filter(Boolean);return{skin:a,first:d,zig:e,frame:g,heroImage:i,kits:f,marquee:j.length?j:c.map(a=>a.title).filter(Boolean)}}(d.design,f,d.trust??(0,t.trustRow)()):null;return(0,b.jsx)(b.Fragment,{children:f.map((a,i)=>{let j=h?(0,b.jsx)(K,{section:a,ctx:d,plan:h,plain:a=>N({section:a,ctx:d,lead:a.id===g})}):(0,b.jsx)(M,{section:a,children:(0,b.jsx)(N,{section:a,ctx:d,lead:a.id===g})});return e?(0,b.jsx)(U,{section:a,selection:e,first:0===i,last:i===f.length-1,children:j},a.id):(0,b.jsx)(c.default.Fragment,{children:j},a.id)})})}],75426),a.s(["FormPlaceholder",0,function(){return(0,b.jsxs)("div",{style:{border:"2px dashed var(--store-accent-border)",borderRadius:"var(--store-radius)",padding:"28px 16px",textAlign:"center",background:"var(--store-accent-tint)"},children:[(0,b.jsx)("p",{style:{fontSize:13,fontWeight:800,color:"var(--store-accent)"},children:"نموذج الطلب"}),(0,b.jsx)("p",{style:{fontSize:11.5,color:"var(--store-muted)",marginTop:4},children:"حقول «الدفع» تبع المتجر وبترتيبه — بتطلع كاملة بالصفحة المنشورة"})]})}],933453);var W=a.i(729526);let X=`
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
`;W.FONTS.filter(a=>a.devOnly).map(a=>{let b=a.stack.split(",")[0].replace(/'/g,"").trim(),c=b.toLowerCase().replace(/\s+/g,"-");return[300,400,500,700,900].map(a=>`@font-face{font-family:'${b}';src:url('/api/dev-fonts/${c}-${a}.woff2') format('woff2');font-weight:${a};font-style:normal;font-display:swap;}`).join("\n")}).join("\n");let Y=(0,v.richTextCss)(),Z=`${X}
${Y}`;a.s(["BLOCK_CSS",0,X,"BLOCK_CSS_WITH_DEV_FONTS",0,Z,"fontHref",0,function(...a){let b=[...new Set(a.filter(Boolean))].map(a=>u.GOOGLE_FAMILY[a]).filter(Boolean);return 0===b.length?null:`https://fonts.googleapis.com/css2?${b.map(a=>`family=${a}`).join("&")}&display=swap`},"specimenHref",0,function(...a){let b=[...new Set(a.filter(Boolean))].map(a=>u.GOOGLE_FAMILY[a]).filter(Boolean).map(a=>a.split(":")[0]);return 0===b.length?null:`https://fonts.googleapis.com/css2?${b.map(a=>`family=${a}`).join("&")}&display=swap`}],629256)},273041,a=>{"use strict";var b=a.i(729526);let c={narrow:"min(100%, 34rem)",normal:"min(100%, 48rem)",wide:"min(100%, 64rem)",full:"100%"},d={none:"0",tight:"clamp(8px, 2vw, 16px)",normal:"clamp(20px, 5vw, 48px)",roomy:"clamp(36px, 9vw, 96px)"},e={none:{section:"0",heading:"6px"},tight:{section:"8px",heading:"10px"}},f={xs:"0.8em",s:"0.9em",m:"1em",l:"1.18em",xl:"1.4em"},g={normal:"400",medium:"600",bold:"700",black:"800"},h=Object.fromEntries(b.FONTS.filter(a=>a.google).map(a=>[a.key,a.google])),i={start:"right",center:"center",end:"left"};function j(a){return a&&/^#[0-9a-fA-F]{3,8}$/.test(a)?a:""}let k=["announcement","urgency","sticky","thankyou"],l=["hero","sticky"];function m(a){return"thankyou"===a?{box:!1,text:!1,textColor:!1,heading:!1,button:!1}:"sticky"===a?{box:!1,text:!0,textColor:!1,heading:!1,button:!0}:{box:!0,text:!0,textColor:!0,heading:!k.includes(a),button:l.includes(a)}}a.s(["GOOGLE_FAMILY",0,h,"isPlainLook",0,function(a){if(!a)return!0;let b=a.text,c=a.button,d=a.background;return(a.width??"normal")==="normal"&&(a.align??"center")==="center"&&(a.space??"normal")==="normal"&&(!d||"none"===d.kind)&&(!b||!b.font&&(!b.scale||"m"===b.scale)&&!b.weight&&!b.italic&&!b.color&&!b.headingColor)&&(!c||!c.fill&&!c.label&&(!c.size||"m"===c.size)&&!c.wide)},"lookForType",0,function(a,b,c){let d=m(a);return{...b,...d.box?{}:{width:c.width,align:c.align,space:c.space,background:c.background},text:d.text?{...b.text,...d.textColor?{}:{color:c.text.color},...d.heading?{}:{headingColor:c.text.headingColor}}:c.text,button:d.button?b.button:c.button}},"lookPartReason",0,function(a,b){return"thankyou"===a?"شكل صفحة الشكر ما بيوصل للصفحة المنشورة — بيتغيّر من قسم «بعد الطلب» بالنموذج.":"button"===b?"form"===a?"زر الطلب بياخد «لون زر التأكيد» من «الدفع» بالمتجر، وإذا ما في لون هناك بياخد اللون الأساسي للصفحة.":"هالقسم ما فيه زر.":"heading"===b?"هالقسم ما فيه عناوين — لونه من «لون النص».":"textColor"===b?"لون كلمات الزر من تبويب «الزر».":"sticky"===a?"الزر العائم مثبّت أسفل الشاشة — ما إله اتساع ولا خلفية.":"هالخيار ما بيأثّر على هالقسم."},"lookParts",0,m,"lookStyles",0,function(a){var h;let k=a??{},l=k.background??{kind:"none"},m=k.text??{},n={paddingTop:d[k.space??"normal"],paddingBottom:d[k.space??"normal"]},o=j(l.from),p=j(l.to),q=(h=l.image)&&/^\/[A-Za-z0-9/_.\-?=&]*$/.test(h)?h:"",r=0;"solid"===l.kind&&o?n.background=o:"gradient"===l.kind&&o?n.background=`linear-gradient(${l.angle??160}deg, ${o}, ${p||o})`:"image"===l.kind&&q&&(n.backgroundImage=`url("${q}")`,n.backgroundSize="cover",n.backgroundPosition="center",n.position="relative",r=Math.min(.8,Math.max(0,l.overlay??.35)));let s={maxWidth:c[k.width??"normal"],marginInline:"auto",textAlign:i[k.align??"center"],position:"relative"},t=k.align&&"center"!==k.align?i[k.align]:"";m.scale&&"m"!==m.scale&&(s.fontSize=f[m.scale]),m.weight&&(s.fontWeight=g[m.weight]),m.italic&&(s.fontStyle="italic"),m.font&&(s.fontFamily=(0,b.stackFor)(m.font)||void 0);let u=j(m.color);u?s.color=u:r>0&&(s.color="#ffffff");let v={};t&&(v["--look-justify"]=t);let w=j(m.headingColor);w&&(v["--look-heading"]=w);let x=k.button??{},y=j(x.fill),z=j(x.label);y&&(v["--look-btn-bg"]=y),z&&(v["--look-btn-fg"]=z),x.size&&"m"!==x.size&&(v["--look-btn-pad"]="s"===x.size?"10px 22px":"18px 52px",v["--look-btn-size"]="s"===x.size?"0.9em":"1.15em"),x.wide&&(v["--look-btn-width"]="100%",v["--look-btn-display"]="block");let A=e[k.space??"normal"];return A&&(v["--look-section-pad"]=A.section,v["--look-h2-gap"]=A.heading),{outer:n,inner:s,overlay:r,vars:v}}])},824610,280239,a=>{"use strict";var b=a.i(156757),c=a.i(866703),d=a.i(167510);let e=["visitor","offer"];a.s(["COUNTDOWN_SOURCES",0,e,"COUNTDOWN_SOURCE_LABEL",0,{visitor:"يدوي — مدّة تبدأ مع كل زائر",offer:"تلقائي — تاريخ انتهاء العرض"},"VISITOR_TIMER_FIX",0,"اربطه بتاريخ انتهاء حقيقي","VISITOR_TIMER_WARNING",0,"العدّاد بيرجع لكل زائر والعرض ما بينتهي"],280239);var f=a.i(729526);let g=b.z.object({kind:b.z.enum(["none","solid","gradient","image"]).default("none"),from:b.z.string().max(9).default(""),to:b.z.string().max(9).default(""),angle:b.z.number().int().min(0).max(360).default(160),image:b.z.string().max(2048).default(""),overlay:b.z.number().min(0).max(.8).default(.35)}).default({kind:"none",from:"",to:"",angle:160,image:"",overlay:.35}),h=b.z.object({font:f.fontValueSchema,scale:b.z.enum(["xs","s","m","l","xl"]).default("m"),weight:b.z.enum(["","normal","medium","bold","black"]).default(""),italic:b.z.boolean().default(!1),color:b.z.string().max(9).default(""),headingColor:b.z.string().max(9).default("")}).default({font:"",scale:"m",weight:"",italic:!1,color:"",headingColor:""}),i=b.z.object({fill:b.z.string().max(9).default(""),label:b.z.string().max(9).default(""),size:b.z.enum(["s","m","l"]).default("m"),wide:b.z.boolean().default(!1)}).default({fill:"",label:"",size:"m",wide:!1}),j=b.z.object({width:b.z.enum(["narrow","normal","wide","full"]).default("normal"),align:b.z.enum(["start","center","end"]).default("center"),space:b.z.enum(["none","tight","normal","roomy"]).default("normal"),background:g,text:h,button:i}).default({width:"normal",align:"center",space:"normal",background:{kind:"none",from:"",to:"",angle:160,image:"",overlay:.35},text:{font:"",scale:"m",weight:"",italic:!1,color:"",headingColor:""},button:{fill:"",label:"",size:"m",wide:!1}}),k={id:b.z.string().min(1),enabled:b.z.boolean().default(!0),look:j},l=b.z.object({...k,type:b.z.literal("announcement"),text:(0,d.richTextSchema)(140).default("")}),m=b.z.object({...k,type:b.z.literal("hero"),variant:b.z.enum(c.LAYOUT_SLOTS.hero).default("productFirst"),image:b.z.string().max(2048).default(""),headline:(0,d.richTextSchema)(120).default(""),subheadline:(0,d.richTextSchema)(240).default(""),showPrice:b.z.boolean().default(!0),ctaText:b.z.string().max(40).default("اطلب الآن")}),n=b.z.object({...k,type:b.z.literal("benefits"),title:(0,d.richTextSchema)(120).default(""),items:b.z.array(b.z.object({title:(0,d.richTextSchema)(80).default(""),text:(0,d.richTextSchema)(200).default("")})).max(8).default([])}),o=b.z.object({...k,type:b.z.literal("gallery"),title:(0,d.richTextSchema)(120).default(""),images:b.z.array(b.z.string().max(2048)).max(12).default([]),layout:b.z.enum(["grid","stack"]).default("grid")}),p=b.z.string().max(2048).refine(a=>""===a||/^https?:\/\//i.test(a)||/^\/[^/]/.test(a)||/^(mailto|tel):/i.test(a),"رابط غير صالح"),q=b.z.object({...k,type:b.z.literal("slider"),title:(0,d.richTextSchema)(120).default(""),images:b.z.array(b.z.string().max(2048)).max(10).default([]),autoplay:b.z.boolean().default(!0),seconds:b.z.number().int().min(2).max(10).default(4),slides:b.z.array(b.z.object({image:b.z.string().max(2048).default(""),title:b.z.string().trim().max(120).default(""),text:b.z.string().trim().max(240).default(""),button:b.z.string().trim().max(40).default(""),link:p.default("")})).max(10).optional()}),r=b.z.object({...k,type:b.z.literal("text"),title:(0,d.richTextSchema)(120).default(""),body:b.z.string().max(4e3).default("")}),s=b.z.object({...k,type:b.z.literal("offers"),title:(0,d.richTextSchema)(120).default("اختر العرض المناسب")}),t=b.z.object({...k,type:b.z.literal("reviews"),title:(0,d.richTextSchema)(120).default("آراء المشترين"),items:b.z.array(b.z.object({name:(0,d.richTextSchema)(60).default(""),text:(0,d.richTextSchema)(400).default(""),stars:b.z.number().int().min(1).max(5).default(5),source:b.z.enum(["whatsapp","facebook","call","other"]).default("other"),proofImage:b.z.string().max(2048).default(""),addedBy:b.z.string().max(80).default(""),addedAt:b.z.string().max(40).default("")})).max(12).default([])}),u=b.z.object({...k,type:b.z.literal("faq"),title:(0,d.richTextSchema)(120).default("أسئلة شائعة"),items:b.z.array(b.z.object({q:b.z.string().max(200).default(""),a:b.z.string().max(800).default("")})).max(12).default([])}),v=b.z.object({...k,type:b.z.literal("comparison"),title:(0,d.richTextSchema)(120).default("لماذا هذا وليس غيره"),oursLabel:b.z.string().max(40).default("منتجنا"),theirsLabel:b.z.string().max(40).default("البدائل"),rows:b.z.array(b.z.object({aspect:b.z.string().max(80).default(""),ours:b.z.string().max(120).default(""),theirs:b.z.string().max(120).default("")})).max(6).default([])}),w=b.z.object({...k,type:b.z.literal("timeline"),title:(0,d.richTextSchema)(120).default("ماذا يحدث مع الوقت"),points:b.z.array(b.z.object({when:b.z.string().max(40).default(""),what:b.z.string().max(240).default("")})).max(5).default([])}),x=b.z.object({...k,type:b.z.literal("quiz"),title:(0,d.richTextSchema)(120).default("أي واحد يناسبك؟"),questions:b.z.array(b.z.object({ask:b.z.string().max(120).default(""),options:b.z.array(b.z.string().max(60)).max(4).default([])})).max(3).default([]),result:(0,d.richTextSchema)(240).default("")}),y=b.z.object({...k,type:b.z.literal("objections"),title:(0,d.richTextSchema)(120).default("ممكن تكون عم تفكر…"),items:b.z.array(b.z.object({doubt:b.z.string().max(160).default(""),answer:b.z.string().max(600).default("")})).max(6).default([]),guarantee:(0,d.richTextSchema)(240).default("")}),z=b.z.object({...k,type:b.z.literal("mechanism"),title:(0,d.richTextSchema)(120).default("كيف يشتغل"),steps:b.z.array(b.z.object({title:b.z.string().max(80).default(""),text:b.z.string().max(240).default("")})).max(5).default([]),ingredients:b.z.array(b.z.object({name:b.z.string().max(60).default(""),does:b.z.string().max(160).default("")})).max(8).default([])}),A=b.z.object({...k,type:b.z.literal("urgency"),text:(0,d.richTextSchema)(140).default(""),countdown:b.z.enum(e).default("visitor"),minutes:b.z.number().int().min(0).max(1440).default(0),showRealStock:b.z.boolean().default(!1)}),B=b.z.object({...k,type:b.z.literal("form"),title:(0,d.richTextSchema)(120).default("أكمل الطلب"),subtitle:(0,d.richTextSchema)(240).default("املأ بياناتك ويتواصل معك فريقنا للتأكيد"),formStyle:b.z.enum(["card","compact"]).default("card"),offerStyle:b.z.enum(["cards","radio","select"]).default("cards"),whatsappAfter:b.z.boolean().default(!0),whatsappLabel:b.z.string().max(40).default("أكّد طلبك على واتساب"),whatsappMessage:b.z.string().max(300).default("مرحباً، بدّي أأكّد طلبي رقم {رقم_الطلب}"),whatsappNumber:b.z.string().max(30).regex(/^[+0-9 ()-]*$/).default(""),whatsappAutoOpen:b.z.boolean().default(!1),whatsappWhen:b.z.enum(["now","end","delay"]).default("now"),whatsappDelay:b.z.number().int().min(1).max(120).default(5),whatsappLook:b.z.enum(["outline","solid","green","floating"]).default("outline"),whatsappShape:b.z.enum(["curved","pill","square"]).default("curved"),whatsappWide:b.z.boolean().default(!1),whatsappColor:b.z.string().regex(/^(#[0-9a-fA-F]{6})?$/).default(""),whatsappIcon:b.z.boolean().default(!1),whatsappPulse:b.z.boolean().default(!1),submitLabel:b.z.string().max(40).default("تأكيد الطلب"),afterOrderFlow:b.z.enum(["together","sequence"]).default("together"),afterOrderBanner:b.z.enum(["none","congrats","countdown"]).default("none"),afterOrderBannerText:b.z.string().max(80).default("مبروك! حابين نهديك عرض خاص قبل ما نجهّز طلبك"),upsellLook:b.z.enum(["card","banner","compact"]).default("card"),crossSellLook:b.z.enum(["list","cards"]).default("list")}),C=b.z.object({...k,type:b.z.literal("trust"),items:b.z.array(b.z.object({title:(0,d.richTextSchema)(40).default(""),text:(0,d.richTextSchema)(80).default("")})).max(4).default([])}),D=b.z.object({...k,type:b.z.literal("footer"),text:(0,d.richTextSchema)(200).default(""),phone:b.z.string().max(40).default(""),logo:b.z.string().max(2048).default(""),columns:b.z.array(b.z.object({title:b.z.string().max(60).default(""),links:b.z.array(b.z.object({label:b.z.string().max(60).default(""),url:p.default("")})).max(8).default([])})).max(4).default([])}),E=b.z.object({...k,type:b.z.literal("thankyou"),title:b.z.string().max(80).default("تم تسجيل طلبك بنجاح"),message:b.z.string().max(400).default("سنتواصل معك قريبًا لتأكيد الطلب.")}),F=b.z.object({...k,type:b.z.literal("sticky"),text:b.z.string().max(40).default("اطلب الآن"),showPrice:b.z.boolean().default(!0),motion:b.z.enum(["none","bounce","sway"]).default("none"),motionSpeed:b.z.enum(["slow","normal","fast"]).default("normal")}),G=b.z.object({...k,type:b.z.literal("catalog"),title:(0,d.richTextSchema)(120).default("تسوّق من المتجر"),source:b.z.enum(["pages","products","both"]).default("pages"),columns:b.z.number().int().min(2).max(4).default(3),cardSize:b.z.enum(["sm","md","lg"]).default("md"),showPrice:b.z.boolean().default(!0),showCategories:b.z.boolean().default(!0),limit:b.z.number().int().min(0).max(60).default(0),sort:b.z.enum(["shelf","newest","best","priceAsc"]).default("shelf")}),H=b.z.discriminatedUnion("type",[l,m,q,n,o,r,s,t,u,v,w,x,y,z,A,B,C,D,F,E,G]),I=b.z.array(H).max(40);function J(a){let b=`${a}-${Math.random().toString(36).slice(2,8)}`,c={announcement:{text:"توصيل مجاني لجميع المحافظات"},hero:{headline:"",subheadline:"",image:"",showPrice:!0,ctaText:"اطلب الآن"},slider:{title:"",images:[],autoplay:!0,seconds:4},benefits:{title:"لماذا هذا المنتج؟",items:[{title:"جودة مضمونة",text:""},{title:"توصيل سريع",text:""},{title:"دفع عند الاستلام",text:""}]},gallery:{title:"صور المنتج",images:[]},catalog:{title:"تسوّق من المتجر",source:"pages",columns:3,cardSize:"md",showPrice:!0,showCategories:!0,limit:0},text:{title:"",body:""},offers:{title:"اختر العرض المناسب"},reviews:{title:"آراء المشترين",items:[{name:"",text:"",stars:5}]},faq:{title:"أسئلة شائعة",items:[{q:"",a:""}]},comparison:{title:"لماذا هذا وليس غيره",oursLabel:"منتجنا",theirsLabel:"البدائل",rows:[{aspect:"",ours:"",theirs:""}]},timeline:{title:"ماذا يحدث مع الوقت",points:[{when:"",what:""}]},quiz:{title:"أي واحد يناسبك؟",questions:[{ask:"",options:["",""]}],result:""},objections:{title:"ممكن تكون عم تفكر…",items:[{doubt:"",answer:""}],guarantee:""},mechanism:{title:"كيف يشتغل",steps:[{title:"",text:""}],ingredients:[{name:"",does:""}]},urgency:{text:"",minutes:0,showRealStock:!1},form:{title:"أكمل الطلب",subtitle:"املأ بياناتك ويتواصل معك فريقنا للتأكيد"},trust:{items:[]},footer:{text:"",phone:"",logo:"",columns:[{title:"عن المتجر",links:[{label:"",url:""}]},{title:"الشروط والسياسات",links:[{label:"",url:""}]}]},sticky:{text:"اطلب الآن",showPrice:!0},thankyou:{title:"تم تسجيل طلبك بنجاح",message:"سنتواصل معك قريبًا لتأكيد الطلب."}};return H.parse({id:b,type:a,enabled:!0,...c[a]})}a.s(["COD_LINE",0,"ادفع عند الاستلام — لا حاجة لبطاقة","LOCKED_SECTIONS",0,["form","sticky"],"SECTION_HINT",0,{announcement:"سطر واحد فوق الصفحة كلها",hero:"أول ما يراه الزائر: صورة وعنوان وسعر",slider:"صور تتقلّب وحدها، ويسحبها الزائر بإصبعه",benefits:"لماذا يشتري — أسطر قصيرة لا فقرات",gallery:"صور إضافية للمنتج",text:"شرح مطوّل بخط الصفحة",offers:"عروض الكميات — تُدار من تبويب العروض",reviews:"تجارب مشترين سابقين",faq:"الأسئلة التي تمنع الشراء",comparison:"منتجك والبدائل — بلا ذكر علامة منافسة بالاسم",timeline:"ما يحدث مع الوقت — بدل صور قبل وبعد",quiz:"ثلاثة أسئلة ثم توصية — ثلاث ضغطات كحد أقصى",objections:"الشكوك التي تمنع الطلب، مسمّاة ومجابة",mechanism:"الخطوات والمكوّنات، وما يفعله كل واحد",urgency:"عدّاد وقت وملاحظة مخزون حقيقية",form:"مكان النموذج في الصفحة",trust:"ثلاث طمأنات تحت الزر",footer:"شعار وروابط صفحات وحقوق",sticky:"يلاحق الزائر وينقله لتعبئة البيانات",thankyou:"ما يقرؤه الزبون بعد إرسال الطلب",catalog:"صفحات الهبوط ومنتجات هذا المتجر — بالحجم والترتيب اللذين تختارهما"},"SECTION_LABEL",0,{announcement:"شريط إعلان",hero:"الواجهة",slider:"سلايدر صور",benefits:"المميزات",gallery:"معرض الصور",text:"نص وشرح",offers:"العروض",reviews:"آراء المشترين",faq:"أسئلة شائعة",comparison:"جدول مقارنة",timeline:"خط زمني",quiz:"اختبار قصير",objections:"الاعتراضات وجوابها",mechanism:"كيف يشتغل",urgency:"تحفيز",form:"نموذج الطلب",trust:"ضمانات",footer:"التذييل",sticky:"زر عائم",thankyou:"صفحة الشكر",catalog:"معروضات المتجر"},"SINGLETON",0,["announcement","hero","offers","form","trust","footer","urgency","sticky","thankyou"],"ensureForm",0,function(a){var b="form";if(a.some(a=>a.type===b&&a.enabled))return a;let c=a.find(a=>a.type===b);return c?a.map(a=>a.id===c.id?{...a,enabled:!0}:a):[...a,J(b)]},"landingSectionSchema",0,H,"landingSectionsSchema",0,I,"newSection",0,J,"parseSections",0,function(a){let b="string"==typeof a?function(a){try{return JSON.parse(a)}catch{return null}}(a):a;if(!Array.isArray(b))return[];let c=[],d=new Set;for(let a of b){let b=H.safeParse(a);b.success&&(d.has(b.data.id)||(d.add(b.data.id),c.push(b.data)))}return c},"starterSections",0,function(){return["announcement","hero","offers","benefits","form","trust","footer"].map(J)}],824610)},866703,a=>{"use strict";let b=Object.freeze({header:["minimal","searchFirst","split","stacked","transparent"],hero:["productFirst","offerStrip","categoryTiles","editorial","slider","splitProof","worldFirst"],categoryNav:["chips","tiles","sidebar","dropdown"],productCard:["portrait","square","wide","compact","tile","world"],categoryPage:["grid2","grid3","list","mixed"],productPage:["gallerySide","galleryTop","sticky"],cart:["drawer","page"]}),c=Object.freeze({categoryPage:Object.freeze({mixed:"grid3"}),cart:Object.freeze({drawer:"page"})});a.s(["LAYOUT_SLOTS",0,b,"effectiveVariant",0,function(a,b){return c[a]?.[b]??b},"liveVariants",0,function(a){return b[a].filter(b=>!c[a]?.[b])},"retiredNoteAr",0,function(a,b){let d=c[a]?.[b];return d?`هذا القالب يحمل \xab${b}\xbb وهو خيار متقاعد لم يعد يُبنى — المتجر يعرض \xab${d}\xbb بدلاً منه.`:null}])},536904,a=>{"use strict";var b=a.i(824610),c=a.i(729526);let d=(a,b,c)=>({type:a,look:b,fields:c}),e=(a,b)=>({background:b?{kind:"gradient",from:a,to:b,angle:160}:{kind:"solid",from:a}}),f={space:"roomy"},g={space:"tight"},h=[{key:"classic",label:"الصفحة الكاملة",hint:"الأكثر استخداماً — تصلح لأي منتج، وفيها كل ما يحتاجه المتردّد",swatch:"#b8256e",theme:{accent:"#b8256e",mood:"clean",font:"tajawal",corners:"soft"},bricks:[d("announcement"),d("hero",f),d("offers"),d("benefits"),d("form"),d("trust"),d("reviews"),d("faq"),d("footer")]},{key:"short",label:"قصيرة وسريعة",hint:"للإعلانات المدفوعة — من الصورة إلى الطلب بأقل عدد خطوات",swatch:"#16a34a",theme:{accent:"#16a34a",mood:"clean",font:"cairo",corners:"soft"},bricks:[d("hero",{...f,button:{size:"l",wide:!0}}),d("benefits",g),d("form"),d("trust",g),d("sticky")]},{key:"urgent",label:"عرض ينتهي",hint:"عدّاد ونُدرة — للحملات ذات مدّة، والمواسم",swatch:"#ef4444",theme:{accent:"#ef4444",mood:"bold",font:"changa",corners:"sharp"},bricks:[d("announcement",{},{text:"العرض ينتهي قريباً — الكمية محدودة"}),d("hero",f),d("urgency",{...e("#fef2f2"),space:"normal"}),d("offers"),d("form"),d("trust",g),d("sticky"),d("footer")]},{key:"luxury",label:"فاخر",hint:"للعطور والساعات والهدايا الغالية — مساحات واسعة وخط كلاسيكي",swatch:"#1c1917",theme:{accent:"#a98545",mood:"warm",font:"aref",corners:"sharp"},bricks:[d("hero",{...f,...e("#1c1917"),text:{headingColor:"#f5f0e6",color:"#d6cec0"},button:{fill:"#a98545",label:"#1c1917"}}),d("gallery",f),d("text",{...f,width:"narrow"},{title:"الحرفية",body:"اكتب هنا قصة المنتج: من صنعه، وممّ صُنع، ولماذا يستحق سعره."}),d("offers",f),d("form"),d("trust",g),d("footer",e("#1c1917"))]},{key:"health",label:"صحي ومكمّلات",hint:"حيث الطمأنة أهم من الصورة — ضمانات وأسئلة قبل الطلب",swatch:"#0d9488",theme:{accent:"#0d9488",mood:"calm",font:"almarai",corners:"soft"},bricks:[d("announcement",{},{text:"منتج أصلي — استرجاع خلال 14 يوماً"}),d("hero"),d("benefits",{},{title:"ماذا يفعل؟",items:[{title:"",text:""},{title:"",text:""},{title:"",text:""}]}),d("trust"),d("text",{width:"narrow"},{title:"طريقة الاستخدام",body:""}),d("faq"),d("offers"),d("form"),d("footer")]},{key:"beauty",label:"جمال وعناية",hint:"الصور تبيع — معرض كبير وآراء حقيقيات",swatch:"#db2777",theme:{accent:"#db2777",mood:"clean",font:"readex",corners:"soft"},bricks:[d("hero",{...e("#fdf2f8"),space:"normal"}),d("gallery",{width:"wide"}),d("benefits",g),d("reviews"),d("offers"),d("form"),d("trust",g),d("sticky")]},{key:"food",label:"طعام ومطبخ",hint:"ألوان دافئة وصور تفتح النفس",swatch:"#ea580c",theme:{accent:"#ea580c",mood:"warm",font:"marhey",corners:"soft"},bricks:[d("announcement"),d("hero",e("#fff7ed")),d("gallery"),d("benefits"),d("offers"),d("form"),d("reviews",g),d("footer")]},{key:"tech",label:"إلكترونيات",hint:"مواصفات وتفاصيل — لمن يقارن قبل أن يشتري",swatch:"#0ea5e9",theme:{accent:"#0ea5e9",mood:"bold",font:"ibm",corners:"sharp"},bricks:[d("hero",{...e("#0f172a"),text:{headingColor:"#f1f5f9",color:"#cbd5e1"}}),d("benefits",{},{title:"المواصفات"}),d("gallery"),d("text",{width:"wide"},{title:"التفاصيل التقنية",body:""}),d("offers"),d("form"),d("faq"),d("trust",g),d("footer")]},{key:"fashion",label:"أزياء",hint:"صور كبيرة وكلام قليل — المقاسات في الأسئلة",swatch:"#111827",theme:{accent:"#111827",mood:"clean",font:"alexandria",corners:"sharp"},bricks:[d("hero",{...f,width:"wide"}),d("gallery",{width:"full",space:"tight"}),d("offers"),d("faq",{},{title:"المقاسات والتبديل"}),d("form"),d("trust",g),d("sticky")]},{key:"gift",label:"هدايا ومناسبات",hint:"للأعياد والمواسم — عرض واضح وعدّاد",swatch:"#7c3aed",theme:{accent:"#7c3aed",mood:"warm",font:"messiri",corners:"soft"},bricks:[d("announcement",{},{text:"توصيل قبل المناسبة — اطلب مبكراً"}),d("hero",e("#faf5ff","#f3e8ff")),d("offers"),d("urgency"),d("gallery",g),d("form"),d("trust",g),d("footer")]},{key:"sport",label:"رياضة ولياقة",hint:"تباين عالٍ وخط عريض — نبرة تحفيزية",swatch:"#facc15",theme:{accent:"#facc15",mood:"bold",font:"baloo",corners:"sharp"},bricks:[d("hero",{...f,...e("#111827"),text:{headingColor:"#facc15",color:"#e5e7eb"},button:{fill:"#facc15",label:"#111827",size:"l",wide:!0}}),d("benefits",{},{title:"النتيجة"}),d("reviews"),d("offers"),d("form"),d("sticky"),d("footer",e("#111827"))]},{key:"kids",label:"أطفال",hint:"ألوان لطيفة وخط مستدير — والأم تقرأ الضمانات",swatch:"#38bdf8",theme:{accent:"#38bdf8",mood:"clean",font:"baloo",corners:"soft"},bricks:[d("hero",e("#f0f9ff")),d("gallery"),d("benefits"),d("trust",{},{items:[{title:"آمن للأطفال",text:""},{title:"دفع عند الاستلام",text:""},{title:"استرجاع سهل",text:""}]}),d("offers"),d("form"),d("faq"),d("footer")]},{key:"service",label:"خدمة أو اشتراك",hint:"لا صور منتج — الشرح والأسئلة هما البيع",swatch:"#475569",theme:{accent:"#475569",mood:"calm",font:"vazir",corners:"soft"},bricks:[d("hero",{space:"normal"}),d("text",{width:"narrow",space:"roomy"},{title:"كيف تعمل الخدمة؟",body:""}),d("benefits",{},{title:"ماذا تشمل؟"}),d("faq"),d("offers"),d("form"),d("trust",g),d("footer")]},{key:"proof",label:"الدليل أولاً",hint:"لمنتج له زبائن كثر — الآراء قبل السعر",swatch:"#059669",theme:{accent:"#059669",mood:"clean",font:"rubik",corners:"soft"},bricks:[d("announcement",{},{text:"أكثر من 1000 عميل"}),d("hero",{space:"normal"}),d("reviews",{...e("#f0fdf4"),space:"roomy"}),d("benefits"),d("gallery",g),d("offers"),d("form"),d("trust",g),d("footer")]},{key:"blank",label:"ابدأ فارغاً",hint:"الواجهة والنموذج فقط — ابنِ الباقي بنفسك",swatch:"#9aa4b2",theme:{},bricks:[d("hero"),d("form")]}];a.s(["PAGE_TEMPLATES",0,h,"buildTemplate",0,function(a){let d=h.find(b=>b.key===a)??h[h.length-1],e=d.bricks.map(a=>{let c=(0,b.newSection)(a.type);var d=a.fields?{...c,...a.fields}:c,e=a.look;if(!e)return d;let f=d.look,g={...f};for(let[a,b]of Object.entries(e))g[a]=b&&"object"==typeof b&&!Array.isArray(b)?{...f[a]??{},...b}:b;return{...d,look:g}});return{sections:b.landingSectionsSchema.parse(e),theme:c.landingThemeSchema.parse({...c.DEFAULT_THEME,...d.theme})}}])},167510,a=>{"use strict";var b=a.i(156757),c=a.i(729526);let d=[{key:"a",label:"لون الهوية",css:"var(--store-accent)"},{key:"0",label:"أسود",css:"#111827"},{key:"1",label:"أبيض",css:"#ffffff"},{key:"2",label:"رمادي",css:"#697586"},{key:"3",label:"أخضر",css:"#16a34a"},{key:"4",label:"أزرق",css:"#0ea5e9"},{key:"5",label:"برتقالي",css:"#f59e0b"},{key:"6",label:"أحمر",css:"#ef4444"},{key:"7",label:"بنفسجي",css:"#7c3aed"}],e=[{key:"xs",label:"أصغر",em:"0.75em"},{key:"s",label:"صغير",em:"0.87em"},{key:"l",label:"كبير",em:"1.2em"},{key:"xl",label:"أكبر",em:"1.5em"}],f=new Set(d.map(a=>a.key)),g=new Set(e.map(a=>a.key)),h=new Set(["b","i","u","s","mark","span","br"]),i={"data-c":a=>f.has(a),"data-s":a=>g.has(a),"data-f":a=>c.FONT_KEYS.includes(a)||c.UPLOADED_FONT_RE.test(a)},j=/&(?:[a-zA-Z][a-zA-Z0-9]{1,30}|#\d{1,7}|#x[0-9a-fA-F]{1,6});/y;function k(a){let b="";for(let c=0;c<a.length;c++){let d=a[c];if("<"===d){b+="&lt;";continue}if(">"===d){b+="&gt;";continue}if("&"===d){j.lastIndex=c;let d=j.exec(a);if(d){b+=d[0],c+=d[0].length-1;continue}b+="&amp;";continue}b+=d}return b}function l(a){if(!a)return"";let b=String(a).slice(0,4e3),c=[],d=[],e=0;for(;e<b.length;){let a,f=b.indexOf("<",e);if(-1===f){c.push(k(b.slice(e)));break}f>e&&c.push(k(b.slice(e,f)));let g=b.indexOf(">",f);if(-1===g){c.push(k(b.slice(f)));break}let j=b.slice(f+1,g).trim();if(e=g+1,j.startsWith("/")){let a=j.slice(1).trim().toLowerCase();if(!h.has(a))continue;let b=d.lastIndexOf(a);if(-1===b)continue;for(let a=d.length-1;a>=b;a--)c.push(`</${d[a]}>`);d.length=b;continue}let l=/^([a-z0-9]+)/i.exec(j);if(!l)continue;let m=l[1].toLowerCase();if(!h.has(m))continue;if("br"===m){c.push("<br />");continue}if(d.length>=6)continue;let n=[],o=/([a-z-]+)\s*=\s*"([^"]*)"|([a-z-]+)\s*=\s*'([^']*)'/gi;for(;a=o.exec(j);){let b=(a[1]||a[3]||"").toLowerCase(),c=a[2]??a[4]??"",d=i[b];d&&d(c)&&n.push(`${b}="${c}"`)}("span"!==m||0!==n.length)&&(d.push(m),c.push(`<${m}${n.length?" "+n.join(" "):""}>`))}for(let a=d.length-1;a>=0;a--)c.push(`</${d[a]}>`);return c.join("")}a.s(["MARK_COLORS",0,d,"MARK_SIZES",0,e,"isRich",0,function(a){return!!(a&&/<\/?[a-z]/i.test(a))},"richTextCss",0,function(){let a=d.map(a=>`.lp-root [data-c="${a.key}"]{color:${a.css};}`).join("\n"),b=e.map(a=>`.lp-root [data-s="${a.key}"]{font-size:${a.em};}`).join("\n");return`${a}
${b}
/* The highlighter uses the theme's own pale tint, so it cannot clash with
   the page it is drawn on — and the text keeps its own colour. */
.lp-root mark{background:var(--store-accent-tint);color:inherit;padding:0 .15em;border-radius:.2em;}
.lp-root u{text-decoration-thickness:.08em;text-underline-offset:.15em;}`},"richTextSchema",0,function(a){return b.z.string().max(Math.min(4e3,4*a+300)).transform(l).refine(b=>(!b?"":String(b).replace(/<br\s*\/?>/gi," ").replace(/<[^>]*>/g,"").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&amp;/g,"&").replace(/\s+/g," ").trim()).length<=a,{message:`النص أطول من ${a} حرفاً`})},"sanitizeRich",0,l])}];

//# sourceMappingURL=_1arjkmh._.js.map