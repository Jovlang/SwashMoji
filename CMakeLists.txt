cmake_minimum_required(VERSION 3.20)
cmake_policy(SET CMP0091 NEW)
project(SwashMoji LANGUAGES CXX)

include(CTest)

if(NOT WIN32 AND NOT CMAKE_SYSTEM_NAME STREQUAL "Linux")
  message(FATAL_ERROR "SwashMoji supports Windows and Linux.")
endif()

# Share the self-contained native runtime between application and tests.
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
add_library(SwashMojiCore STATIC
  src/catalog.cpp src/text.cpp src/search.cpp src/personalization.cpp src/storage.cpp
  src/localization.cpp src/insertion.cpp src/picker.cpp)
target_compile_features(SwashMojiCore PUBLIC cxx_std_17)
target_include_directories(SwashMojiCore PUBLIC "${CMAKE_CURRENT_SOURCE_DIR}" "${CMAKE_CURRENT_SOURCE_DIR}/src")

if(WIN32)
  target_sources(SwashMojiCore PRIVATE
    src/text_win32.cpp src/platform_win32.cpp src/localization_win32.cpp
    src/insertion_win32.cpp src/edit_controls.cpp)
  target_compile_definitions(SwashMojiCore PUBLIC UNICODE _UNICODE WIN32_LEAN_AND_MEAN NOMINMAX)
  target_link_libraries(SwashMojiCore PUBLIC user32 normaliz comctl32 ole32 advapi32)
else()
  find_package(ICU REQUIRED COMPONENTS uc)
  target_sources(SwashMojiCore PRIVATE src/text_linux.cpp src/platform_linux.cpp)
  target_link_libraries(SwashMojiCore PUBLIC ICU::uc)
endif()

if(MSVC)
  # Source files are UTF-8; make non-ASCII UI strings compile correctly.
  target_compile_options(SwashMojiCore PUBLIC /utf-8)
endif()

if(BUILD_TESTING)
  add_executable(SwashMojiCombinationTests tests/combination_tests.cpp)
  target_link_libraries(SwashMojiCombinationTests PRIVATE SwashMojiCore)
  add_test(NAME combinations COMMAND SwashMojiCombinationTests "${CMAKE_CURRENT_SOURCE_DIR}/emojis.txt")
  add_executable(SwashMojiPickerTests tests/picker_tests.cpp)
  target_link_libraries(SwashMojiPickerTests PRIVATE SwashMojiCore)
  add_test(NAME picker COMMAND SwashMojiPickerTests "${CMAKE_CURRENT_SOURCE_DIR}/emojis.txt")
  add_executable(SwashMojiRankingTests tests/ranking_tests.cpp)
  target_compile_features(SwashMojiRankingTests PRIVATE cxx_std_17)
  target_include_directories(SwashMojiRankingTests PRIVATE "${CMAKE_CURRENT_SOURCE_DIR}/src")
  add_test(NAME ranking COMMAND SwashMojiRankingTests)
  add_executable(SwashMojiCoreTests tests/core_tests.cpp)
  target_link_libraries(SwashMojiCoreTests PRIVATE SwashMojiCore)
  add_test(NAME core COMMAND SwashMojiCoreTests "${CMAKE_CURRENT_SOURCE_DIR}/emojis.txt")
  add_executable(SwashMojiStorageTests tests/storage_tests.cpp)
  target_link_libraries(SwashMojiStorageTests PRIVATE SwashMojiCore)
  add_test(NAME storage COMMAND SwashMojiStorageTests)
  add_executable(SwashMojiInsertionTests tests/insertion_tests.cpp)
  target_link_libraries(SwashMojiInsertionTests PRIVATE SwashMojiCore)
  add_test(NAME insertion COMMAND SwashMojiInsertionTests)
  add_executable(SwashMojiVocabularyTests tests/vocabulary_tests.cpp)
  target_link_libraries(SwashMojiVocabularyTests PRIVATE SwashMojiCore)
  add_test(NAME vocabulary COMMAND SwashMojiVocabularyTests "${CMAKE_CURRENT_SOURCE_DIR}")
  add_executable(SwashMojiLearningTests tests/learning_tests.cpp)
  target_link_libraries(SwashMojiLearningTests PRIVATE SwashMojiCore)
  add_test(NAME learning COMMAND SwashMojiLearningTests)
  if(DEFINED ENV{SWASHMOJI_PYTHON})
    set(Python3_EXECUTABLE "$ENV{SWASHMOJI_PYTHON}" CACHE FILEPATH "Python for catalog tests" FORCE)
  endif()
  find_package(Python3 3.10 COMPONENTS Interpreter QUIET)
  if(Python3_Interpreter_FOUND)
    add_test(NAME catalog_generator COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tests/test_catalog_generator.py")
  endif()
endif()

configure_file(emojis.txt emojis.txt COPYONLY)
configure_file(intent_phrases.tsv intent_phrases.tsv COPYONLY)
configure_file(LICENSE LICENSE COPYONLY)
configure_file(third_party/UNICODE_LICENSE.txt UNICODE_LICENSE.txt COPYONLY)

if(NOT WIN32)
  set(extension_dir "${CMAKE_CURRENT_BINARY_DIR}/gnome-extension")
  foreach(file extension.js metadata.json picker.js protocol.js
               schemas/org.gnome.shell.extensions.swashmoji.gschema.xml)
    configure_file("linux/${file}" "${extension_dir}/${file}" COPYONLY)
  endforeach()
  foreach(file emojis.txt intent_phrases.tsv LICENSE third_party/UNICODE_LICENSE.txt)
    get_filename_component(filename "${file}" NAME)
    configure_file("${file}" "${extension_dir}/${filename}" COPYONLY)
  endforeach()
  add_executable(swashmoji-catalog linux/catalog_query.cpp)
  target_link_libraries(swashmoji-catalog PRIVATE SwashMojiCore)
  set_target_properties(swashmoji-catalog PROPERTIES RUNTIME_OUTPUT_DIRECTORY "${extension_dir}")
  add_custom_target(swashmoji-gnome-package
    COMMAND gnome-extensions pack --force
      --extra-source=picker.js --extra-source=protocol.js
      --extra-source=swashmoji-catalog --extra-source=emojis.txt
      --extra-source=intent_phrases.tsv --extra-source=LICENSE --extra-source=UNICODE_LICENSE.txt
      --out-dir "${CMAKE_CURRENT_BINARY_DIR}" "${extension_dir}"
    DEPENDS swashmoji-catalog
    VERBATIM)
  if(BUILD_TESTING)
    find_program(GJS_EXECUTABLE gjs)
    if(GJS_EXECUTABLE)
      add_test(NAME gnome_protocol COMMAND "${GJS_EXECUTABLE}" -m
        "${CMAKE_CURRENT_SOURCE_DIR}/tests/linux_protocol_test.js")
    endif()
  endif()
  if(BUILD_TESTING AND Python3_Interpreter_FOUND)
    add_test(NAME gnome_catalog COMMAND "${Python3_EXECUTABLE}"
      "${CMAKE_CURRENT_SOURCE_DIR}/tests/linux_catalog_test.py" "$<TARGET_FILE:swashmoji-catalog>" "${extension_dir}")
  endif()
  return()
endif()

add_executable(SwashMoji WIN32 src/main.cpp src/vocabulary.cpp src/app.rc)
target_compile_features(SwashMoji PRIVATE cxx_std_17)
target_compile_definitions(SwashMoji PRIVATE UNICODE _UNICODE WIN32_LEAN_AND_MEAN NOMINMAX)
target_link_libraries(SwashMoji PRIVATE SwashMojiCore user32 shell32 comdlg32 uxtheme dwmapi d2d1 dwrite ole32 oleaut32 uiautomationcore)

if(BUILD_TESTING)
  add_executable(SwashMojiReleaseTests tests/release_tests.cpp)
  target_link_libraries(SwashMojiReleaseTests PRIVATE SwashMojiCore)
  add_test(NAME release_smoke COMMAND SwashMojiReleaseTests "${CMAKE_CURRENT_BINARY_DIR}")
  add_executable(SwashMojiPerformance tests/performance.cpp src/vocabulary.cpp src/app.rc)
  target_link_libraries(SwashMojiPerformance PRIVATE SwashMojiCore shell32 uxtheme dwmapi d2d1 dwrite ole32 uiautomationcore)
  if(MSVC)
    target_link_options(SwashMojiPerformance PRIVATE /MANIFEST:NO)
  endif()
  add_executable(SwashMojiCombinationEditorTests tests/combination_editor_tests.cpp src/app.rc)
  add_executable(SwashMojiCombinationPreview WIN32 tests/combination_preview.cpp src/app.rc)
  target_link_libraries(SwashMojiCombinationPreview PRIVATE SwashMojiCore uxtheme dwmapi d2d1 dwrite)
  target_link_libraries(SwashMojiCombinationEditorTests PRIVATE SwashMojiCore uxtheme dwmapi d2d1 dwrite)
  add_test(NAME combination_editor COMMAND SwashMojiCombinationEditorTests "${CMAKE_CURRENT_SOURCE_DIR}/emojis.txt")
  add_executable(SwashMojiKeyboardTests tests/picker_keyboard_tests.cpp src/vocabulary.cpp src/app.rc)
  target_link_libraries(SwashMojiKeyboardTests PRIVATE SwashMojiCore shell32 uxtheme dwmapi d2d1 dwrite ole32 uiautomationcore)
  add_test(NAME picker_keyboard COMMAND SwashMojiKeyboardTests)
  add_executable(SwashMojiEditControlTests tests/edit_control_tests.cpp)
  target_link_libraries(SwashMojiEditControlTests PRIVATE SwashMojiCore)
  add_test(NAME edit_controls COMMAND SwashMojiEditControlTests)
  add_executable(SwashMojiNativeInputTests tests/native_input_tests.cpp)
  target_link_libraries(SwashMojiNativeInputTests PRIVATE SwashMojiCore)
  add_executable(SwashMojiPickerVocabularyTests tests/picker_vocabulary_tests.cpp src/vocabulary.cpp src/app.rc)
  target_link_libraries(SwashMojiPickerVocabularyTests PRIVATE SwashMojiCore shell32 uxtheme dwmapi d2d1 dwrite ole32 uiautomationcore)
  add_executable(SwashMojiPickerPreview WIN32 tests/picker_preview.cpp src/vocabulary.cpp src/app.rc)
  target_link_libraries(SwashMojiPickerPreview PRIVATE SwashMojiCore shell32 uxtheme dwmapi d2d1 dwrite ole32 uiautomationcore)
  add_executable(SwashMojiVocabularyPreview WIN32 tests/vocabulary_preview.cpp src/vocabulary.cpp src/app.rc)
  target_link_libraries(SwashMojiVocabularyPreview PRIVATE SwashMojiCore uxtheme dwmapi d2d1 dwrite)
  add_executable(SwashMojiLanguagePreview WIN32 tests/vocabulary_preview.cpp src/app.rc)
  target_compile_definitions(SwashMojiLanguagePreview PRIVATE SWASHMOJI_LANGUAGE_PREVIEW)
  target_link_libraries(SwashMojiLanguagePreview PRIVATE SwashMojiCore uxtheme dwmapi)
  if(MINGW)
    target_link_options(SwashMojiReleaseTests PRIVATE -municode)
    target_link_options(SwashMojiCombinationPreview PRIVATE -municode)
    target_link_options(SwashMojiNativeInputTests PRIVATE -municode)
    target_link_options(SwashMojiPickerVocabularyTests PRIVATE -municode)
    target_link_options(SwashMojiPickerPreview PRIVATE -municode)
    target_link_options(SwashMojiVocabularyPreview PRIVATE -municode)
    target_link_options(SwashMojiLanguagePreview PRIVATE -municode)
  endif()
  # Explicit invocation: opens a temporary target window and submits real input.
  # Keep ordinary CTest runs independent of desktop focus and user activity.
  set_property(TARGET SwashMojiRankingTests PROPERTY
    MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
endif()

# Keep the native MSVC build self-contained without a separate VC runtime install.
set_property(TARGET SwashMoji PROPERTY
  MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")

if(MSVC)
  # src/app.rc embeds the complete PMv2/common-controls manifest.
  target_link_options(SwashMoji PRIVATE /MANIFEST:NO)
  if(BUILD_TESTING)
    target_link_options(SwashMojiCombinationPreview PRIVATE /MANIFEST:NO)
    target_link_options(SwashMojiCombinationEditorTests PRIVATE /MANIFEST:NO)
    target_link_options(SwashMojiKeyboardTests PRIVATE /MANIFEST:NO)
    target_link_options(SwashMojiPickerVocabularyTests PRIVATE /MANIFEST:NO)
    target_link_options(SwashMojiPickerPreview PRIVATE /MANIFEST:NO)
    target_link_options(SwashMojiVocabularyPreview PRIVATE /MANIFEST:NO)
    target_link_options(SwashMojiLanguagePreview PRIVATE /MANIFEST:NO)
  endif()
endif()

# Portable runtime payload only; verification tools and profiles stay outside it.
install(TARGETS SwashMoji RUNTIME DESTINATION .)
install(FILES emojis.txt intent_phrases.tsv LICENSE third_party/UNICODE_LICENSE.txt DESTINATION .)

# MinGW remains supported when used as a native Windows compiler.
if(MINGW)
  target_link_options(SwashMoji PRIVATE -municode -static -static-libgcc -static-libstdc++)
endif()
