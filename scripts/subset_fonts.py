# 글꼴 줄이기: 사이트에 실제로 쓰인 글자만 남긴 woff2를 만든다.
# python3 scripts/subset_fonts.py <글자 파일> <원본 폴더> <출력 폴더>
# OFL 예약 글꼴 이름(Pretendard)은 수정본에 쓸 수 없어서 내부 이름을 바꾼다. 저작권·라이선스 항목(0, 13, 14)은 그대로 둔다.
import sys, glob, os
from fontTools import subset
from fontTools.ttLib import TTFont

chars_file, src_dir, out_dir = sys.argv[1:4]
text = open(chars_file, encoding='utf-8').read()
for src in sorted(glob.glob(os.path.join(src_dir, '*.woff2'))):
    font = TTFont(src)
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['*']
    opts.name_IDs = ['*']
    opts.name_languages = ['*']
    s = subset.Subsetter(opts)
    s.populate(text=text)
    s.subset(font)
    for rec in font['name'].names:
        if rec.nameID in (1, 3, 4, 6, 16, 17, 18, 21, 22, 25):
            rec.string = rec.toUnicode().replace('Pretendard', 'BigyoSans')
    font.flavor = 'woff2'
    out = os.path.join(out_dir, os.path.basename(src))
    font.save(out)
    print(os.path.basename(src), os.path.getsize(src) // 1024, 'KB ->', os.path.getsize(out) // 1024, 'KB')
