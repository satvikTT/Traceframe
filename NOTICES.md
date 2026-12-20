# Credits and data provenance

## Experiment data

M. J. Huiskes and M. S. Lew, *The MIR Flickr Retrieval Evaluation*, ACM MIR 2008. [Collection and license information](https://press.liacs.nl/mirflickr/) · [Official download](https://press.liacs.nl/mirflickr/mirdownload.html) · [Archive mirror](https://www.kaggle.com/datasets/matteocastrignano/mirflickr). Individual image licenses vary. The initial experiment used the official archive. The reconstruction used the complete mirror. There are no MIRFLICKR photographs or ALASKA2 competition files in the release. The audit manifest contains filenames and stable hashes. Hashed owner identifiers are pseudonymous.

## Demonstration photos

The [scikit-image examples](https://scikit-image.org/docs/stable/api/skimage.data.html) supplied four public-domain images. The four versions per photo are 128 × 128 research fixtures. They are independent of the dataset.

| Prefix | Credit and status |
| --- | --- |
| astronaut | NASA, Eileen Collins portrait, public domain |
| rocket | SpaceX, DSCOVR launch, public domain |
| chelsea | Stefan van der Walt, CC0 |
| coffee | Rachel Michetti, CC0, Pikolo Espresso Bar |

## Dependencies

- The entropy decoder in `web/vendor/jpeg-dct.js` is adapted from [jpeg-js 0.4.4](https://github.com/jpeg-js/jpeg-js). The adaptation preserves compressed blocks, omits RGB reconstruction and URL loading, and adds input checks. Copyright 2011 notmasteryet and 2014 Eugene Ware. The Apache 2.0 and BSD notices are bundled under `web/vendor`.
- The browser bundles Latin subsets of [DM Sans](https://github.com/google/fonts/tree/main/ofl/dmsans) and [Anton](https://github.com/google/fonts/tree/main/ofl/anton), copyright their respective project authors. Their SIL Open Font License texts are in the web/vendor directory and the offline page. Glinken and Birthhold are optional local font names. Neither commercial font file is redistributed.
- Python dependencies are installed separately. [jpeglib](https://pypi.org/project/jpeglib/) exposes compressed JPEG coefficients. [conseal](https://conseal.readthedocs.io/en/latest/) supplies three statistical simulators. The requirements files record the tested versions.

The authors of the source works do not endorse this project.
